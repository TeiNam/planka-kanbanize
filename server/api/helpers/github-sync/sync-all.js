/**
 * 연결된 모든 보드를 동기화한다. config/bootstrap.js 의 5분 cron 이 부른다.
 */

const { createGithubClient } = require('../../../utils/github-client');

// 이전 실행이 아직 끝나지 않았으면 이번 실행은 건너뛴다
let isRunning = false;

module.exports = {
  async fn() {
    // 겹침 확인은 await 전에 한다(그사이 다음 실행이 끼어들지 않게)
    if (isRunning) {
      return;
    }

    isRunning = true;

    try {
      if (!(await sails.helpers.githubSync.getToken())) {
        return;
      }

      // 요청마다 지금 토큰을 읽는다. 주기 도중 관리자가 바꾸면 남은 요청은 새 토큰으로 보내고, 지우면 보내지 않는다.
      const client = createGithubClient({
        getToken: () => sails.helpers.githubSync.getToken(),
        proxyUrl: sails.config.custom.outgoingProxy,
      });
      const boards = await Board.qm.getAllGithubLinked();

      // eslint-disable-next-line no-restricted-syntax
      for (const board of boards) {
        try {
          // eslint-disable-next-line no-await-in-loop
          await sails.helpers.githubSync.syncBoard.with({ board, client });
        } catch (error) {
          // 토큰을 지웠으면 남은 보드도 보내지 못하니 이번 주기를 접는다(실패가 아니다)
          if (error.isTokenRemoved) {
            sails.log.info('[github-sync] 주기 도중 토큰이 지워져 남은 보드를 건너뜀');
            return;
          }

          sails.log.error(
            `[github-sync] 보드 ${board.id} (${board.githubRepository}) 동기화 실패: ${error.message}`,
          );
        }
      }
    } finally {
      isRunning = false;
    }
  },
};
