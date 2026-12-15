/**
 * 연결된 모든 보드를 동기화한다. config/bootstrap.js 의 5분 cron 이 부른다.
 */

const { createGithubClient } = require('../../../utils/github-client');

// 이전 실행이 아직 끝나지 않았으면 이번 실행은 건너뛴다
let isRunning = false;

const getProjectToken = (projectId) => sails.helpers.githubSync.getToken.with({ projectId });

// 한 프로젝트의 연결된 보드를 그 프로젝트 토큰으로 돈다. 토큰이 없으면 건너뛴다(오류 아님, 조회 시각도 넘기지 않음).
const syncProjectBoards = async (projectId, boards) => {
  if (!(await getProjectToken(projectId))) {
    return;
  }

  // 요청마다 지금 토큰을 읽는다. 주기 도중 프로젝트 관리자가 바꾸면 남은 요청은 새 토큰으로 보내고, 지우면 보내지 않는다.
  const client = createGithubClient({
    getToken: () => getProjectToken(projectId),
    proxyUrl: sails.config.custom.outgoingProxy,
  });

  // eslint-disable-next-line no-restricted-syntax
  for (const board of boards) {
    try {
      // eslint-disable-next-line no-await-in-loop
      await sails.helpers.githubSync.syncBoard.with({ board, client });
    } catch (error) {
      // 토큰을 지웠으면 이 프로젝트의 남은 보드도 보내지 못하니 접는다(실패가 아니다). 다른 프로젝트는 계속한다.
      if (error.isTokenRemoved) {
        sails.log.info(
          `[github-sync] 주기 도중 프로젝트 ${projectId} 의 토큰이 지워져 남은 보드를 건너뜀`,
        );
        return;
      }

      sails.log.error(
        `[github-sync] 보드 ${board.id} (${board.githubRepository}) 동기화 실패: ${error.message}`,
      );
    }
  }
};

module.exports = {
  async fn() {
    // 겹침 확인은 await 전에 한다(그사이 다음 실행이 끼어들지 않게)
    if (isRunning) {
      return;
    }

    isRunning = true;

    try {
      const boards = await Board.qm.getAllGithubLinked();
      const boardsByProjectId = _.groupBy(boards, 'projectId');
      // 토큰이 있는 프로젝트만 한 번에 골라 돈다(프로젝트마다 묻지 않게)
      const tokenRecords = await ProjectGithubSyncToken.qm.getByProjectIds(
        Object.keys(boardsByProjectId),
      );

      // eslint-disable-next-line no-restricted-syntax
      for (const { projectId } of tokenRecords) {
        const projectBoards = boardsByProjectId[projectId];

        // eslint-disable-next-line no-await-in-loop
        await syncProjectBoards(projectId, projectBoards);
      }
    } finally {
      isRunning = false;
    }
  },
};
