/**
 * 보드의 GitHub 연결을 해제한다. 카드에 저장된 이슈 정보는 남겨서 링크가 계속 보이게 한다.
 */

module.exports = {
  inputs: {
    board: {
      type: 'ref',
      required: true,
    },
    request: {
      type: 'ref',
    },
  },

  async fn(inputs) {
    const board = await Board.qm.updateOne(inputs.board.id, {
      githubRepository: null,
      githubLinkedAt: null,
      githubLinkedByUserId: null,
      githubSyncedAt: null,
      githubRepositoryId: null,
      githubPublicConfirmed: false,
      githubSyncError: null,
    });

    if (board) {
      sails.sockets.broadcast(
        `board:${board.id}`,
        'boardUpdate',
        {
          item: board,
        },
        inputs.request,
      );
    }

    return board;
  },
};
