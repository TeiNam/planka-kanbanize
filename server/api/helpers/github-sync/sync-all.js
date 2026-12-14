/**
 * 연결된 모든 보드를 동기화한다. config/bootstrap.js 의 5분 cron 이 부른다.
 */

const { createGithubClient } = require('../../../utils/github-client');

// 이전 실행이 아직 끝나지 않았으면 이번 실행은 건너뛴다
let isRunning = false;

module.exports = {
  async fn() {
    const token = sails.config.custom.githubSyncToken;

    if (!token || isRunning) {
      return;
    }

    isRunning = true;

    try {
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
