/**
 * 카드 생성·수정 뒤 GitHub 동기화를 요청 흐름 밖에서 돌린다.
 * 실패해도 요청에는 영향이 없고, 놓친 것은 주기 작업이 다시 맞춘다.
 */

const { createGithubClient } = require('../../../utils/github-client');
const { isBlockingSyncError } = require('../../../utils/github-sync');

const syncLater = async ({ cardId, isListChanged }) => {
  const card = await Card.qm.getOneById(cardId);

  if (!card) {
    return;
  }

  const board = await Board.qm.getOneById(card.boardId);

  // 주기 작업이 저장소 문제(이름 재사용·공개 전환 등)를 찾아 멈춘 보드는 풀릴 때까지 보내지 않는다
  if (!board || !board.githubRepository || isBlockingSyncError(board.githubSyncError)) {
    return;
  }

  const project = await Project.qm.getOneById(board.projectId);
  const lists = await List.qm.getByBoardId(board.id);
  const actorUser = board.githubLinkedByUserId
    ? await User.qm.getOneById(board.githubLinkedByUserId)
    : null;

  await sails.helpers.githubSync.syncCard.with({
    cardId,
    board,
    project,
    lists,
    isListChanged,
    actorUser: actorUser || undefined,
    client: createGithubClient({
      token: sails.config.custom.githubSyncToken,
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
    isListChanged: {
      type: 'boolean',
      defaultsTo: false,
    },
  },

  fn(inputs) {
    if (!sails.config.custom.githubSyncToken) {
      return;
    }

    setImmediate(async () => {
      try {
        await syncLater(inputs);
      } catch (error) {
        sails.log.error(`[github-sync] 카드 ${inputs.cardId} 즉시 동기화 실패: ${error.message}`);
      }
    });
  },
};
