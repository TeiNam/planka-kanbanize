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
      // 관리 화면에서 바꾼 토큰도 다음 주기부터 쓴다
      const token = await sails.helpers.githubSync.getToken();

      if (!token) {
        return;
      }

      const client = createGithubClient({
        token,
        proxyUrl: sails.config.custom.outgoingProxy,
      });
      const boards = await Board.qm.getAllGithubLinked();

      // eslint-disable-next-line no-restricted-syntax
      for (const board of boards) {
        try {
          // eslint-disable-next-line no-await-in-loop
          await sails.helpers.githubSync.syncBoard.with({ board, client });
        } catch (error) {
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
