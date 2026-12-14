/**
 * 연결된 보드 하나를 GitHub 저장소와 맞춘다(주기 작업 한 번 분량).
 * 설계: .kiro/specs/github-issue-sync/design.md 5장 "주기 작업"
 */

const { SINCE_OVERLAP_MS, extractCardIdFromBody } = require('../../../utils/github-sync');

// 받아온 이슈 중 카드에 넘길 것: 연결된 카드는 번호로, 이슈 정보가 없는 카드는 본문 표식으로 찾는다
const findRemoteIssue = (card, { repository, issueByNumber, issueByCardId }) => {
  if (!card.githubIssue) {
    return issueByCardId[card.id];
  }

  return card.githubIssue.repository === repository
    ? issueByNumber[card.githubIssue.number]
    : undefined;
};

module.exports = {
  inputs: {
    board: {
      type: 'ref',
      required: true,
    },
    client: {
      type: 'ref',
      required: true,
    },
  },

  async fn({ board, client }) {
    const repository = board.githubRepository;
    // 조회 중에 바뀐 것을 놓치지 않도록 시작 시각을 저장한다
    const startedAt = new Date();
    const since = new Date(
      new Date(board.githubSyncedAt || board.githubLinkedAt).getTime() - SINCE_OVERLAP_MS,
    ).toISOString();

    // 목록 조회가 실패하면 그대로 던진다. 조회 시각을 저장하지 않으므로 다음 주기에 같은 구간을 다시 본다.
    const issues = await client.listIssuesSince(repository, since);

    const project = await Project.qm.getOneById(board.projectId);
    const lists = await List.qm.getByBoardId(board.id);
    const cards = await Card.qm.getByBoardId(board.id);
    const actorUser = board.githubLinkedByUserId
      ? await User.qm.getOneById(board.githubLinkedByUserId)
      : null;

    const remoteIssues = {
      repository,
      issueByNumber: _.keyBy(issues, 'number'),
      issueByCardId: issues.reduce((result, issue) => {
        const cardId = extractCardIdFromBody(issue.body, sails.config.session.secret);
        return cardId ? { ...result, [cardId]: issue } : result;
      }, {}),
    };

    let isCompleted = true;

    // GitHub 2차 한도 권고에 따라 변경 요청을 동시에 보내지 않는다
    // eslint-disable-next-line no-restricted-syntax
    for (const card of cards) {
      // 주기 도중 연결을 끊거나 다른 저장소로 바꿨으면 옛 저장소에 쓰지 않도록 멈춘다
      // eslint-disable-next-line no-await-in-loop
      const currentBoard = await Board.qm.getOneById(board.id);

      if (!currentBoard || currentBoard.githubRepository !== repository) {
        sails.log.info(`[github-sync] ${repository}: 주기 도중 연결이 바뀌어 멈춤`);
        return { isCompleted: false };
      }

      try {
        // eslint-disable-next-line no-await-in-loop
        await sails.helpers.githubSync.syncCard.with({
          board: currentBoard,
          project,
          lists,
          client,
          cardId: card.id,
          actorUser: actorUser || undefined,
          remoteIssue: findRemoteIssue(card, remoteIssues),
        });
      } catch (error) {
        if (error.isRateLimited) {
          sails.log.warn(`[github-sync] ${repository}: rate limit, 이번 주기를 건너뜀`);
          return { isCompleted: false };
        }

        // 받아온 변경을 반영하지 못했을 수 있으니 조회 시각을 저장하지 않는다
        isCompleted = false;
        sails.log.error(`[github-sync] 카드 ${card.id} 동기화 실패: ${error.message}`);
      }
    }

    if (!isCompleted) {
      return { isCompleted };
    }

    // 마지막 카드 뒤에 연결이 바뀌었으면 새 연결의 조회 시각을 덮어쓰지 않는다
    const updatedBoard = await Board.qm.updateOne(
      { id: board.id, githubRepository: repository },
      { githubSyncedAt: startedAt.toISOString() },
    );

    if (!updatedBoard) {
      return { isCompleted: false };
    }

    sails.sockets.broadcast(`board:${board.id}`, 'boardUpdate', {
      item: updatedBoard,
    });

    return { isCompleted };
  },
};
