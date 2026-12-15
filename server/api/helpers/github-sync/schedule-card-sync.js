/**
 * 카드 생성·수정 뒤 GitHub 동기화를 요청 흐름 밖에서 돌린다.
 * 실패해도 요청에는 영향이 없고, 놓친 것은 주기 작업이 다시 맞춘다.
 */

const { createGithubClient } = require('../../../utils/github-client');
const { isBlockingSyncError } = require('../../../utils/github-sync');

const getProjectToken = (projectId) => sails.helpers.githubSync.getToken.with({ projectId });

const syncLater = async ({ cardId }) => {
  const card = await Card.qm.getOneById(cardId);

  if (!card) {
    return;
  }

  const board = await Board.qm.getOneById(card.boardId);

  // 주기 작업이 저장소 문제(이름 재사용·공개 전환 등)를 찾아 멈춘 보드는 풀릴 때까지 보내지 않는다
  if (!board || !board.githubRepository || isBlockingSyncError(board.githubSyncError)) {
    return;
  }

  // 보드가 속한 프로젝트의 토큰만 쓴다. 없으면 보내지 않는다
  if (!(await getProjectToken(board.projectId))) {
    return;
  }

  const project = await Project.qm.getOneById(board.projectId);
  const actorUser = board.githubLinkedByUserId
    ? await User.qm.getOneById(board.githubLinkedByUserId)
    : null;

  await sails.helpers.githubSync.syncCard.with({
    cardId,
    board,
    project,
    actorUser: actorUser || undefined,
    // 앞 작업을 기다리는 사이 프로젝트 관리자가 토큰을 바꾸거나 지울 수 있어 요청마다 지금 토큰을 읽는다(지웠으면 보내지 않는다)
    client: createGithubClient({
      getToken: () => getProjectToken(board.projectId),
      proxyUrl: sails.config.custom.outgoingProxy,
    }),
  });
};

module.exports = {
  sync: true,

  inputs: {
    cardId: {
      type: 'string',
      required: true,
    },
  },

  fn(inputs) {
    setImmediate(async () => {
      try {
        await syncLater(inputs);
      } catch (error) {
        // 토큰을 지워 보내지 않은 것은 실패가 아니다(다시 넣으면 주기 작업이 맞춘다)
        if (!error.isTokenRemoved) {
          sails.log.error(`[github-sync] 카드 ${inputs.cardId} 즉시 동기화 실패: ${error.message}`);
        }
      }
    });
  },
};
