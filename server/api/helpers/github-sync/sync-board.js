/**
 * 연결된 보드 하나를 GitHub 저장소와 맞춘다(주기 작업 한 번 분량).
 * 설계: .kiro/specs/github-issue-sync/design.md 5장 "주기 작업"
 */

const {
  SINCE_OVERLAP_MS,
  isSameRepository,
  needsSync,
  getRepositorySyncError,
  isBlockingSyncError,
  isSameLink,
} = require('../../../utils/github-sync');
const { GithubApiError } = require('../../../utils/github-client');

// 받아온 이슈 중 카드에 넘길 것: 연결된 카드는 번호로 찾는다. 이슈 정보가 없는 카드는 넘기지 않는다
// (이번 조회 구간에는 원본이 없고 복사본만 있을 수 있어, 카드 동기화가 카드를 만든 때부터 표식으로 찾는다).
const findRemoteIssue = (card, { board, issueByNumber }) =>
  card.githubIssue && isSameRepository(card.githubIssue, board)
    ? issueByNumber[card.githubIssue.number]
    : undefined;

// 처음 조회(연결·재연결 직후)는 카드가 마지막으로 본 이슈 시각까지 거슬러 본다(끊겨 있던 동안의 변경도 받게)
const getSinceTime = (board, cards) => {
  if (board.githubSyncedAt) {
    return new Date(board.githubSyncedAt).getTime();
  }

  return cards.reduce((earliest, { githubIssue }) => {
    if (!githubIssue || !isSameRepository(githubIssue, board) || !githubIssue.updatedAt) {
      return earliest;
    }

    return Math.min(earliest, new Date(githubIssue.updatedAt).getTime());
  }, new Date(board.githubLinkedAt).getTime());
};

// 저장소가 그대로인지, 토큰이 아직 통하는지 본다. rate limit·네트워크·GitHub 장애(5xx)는 던진다(다음 주기에 다시).
const checkRepository = async (board, client) => {
  try {
    const githubRepository = await client.getRepository(board.githubRepository);

    return { githubRepository, syncError: getRepositorySyncError(githubRepository, board) };
  } catch (error) {
    if (!(error instanceof GithubApiError) || error.isRateLimited || error.status >= 500) {
      throw error;
    }

    return {
      githubRepository: null,
      syncError:
        error.status === 401
          ? Board.GithubSyncErrors.UNAUTHORIZED
          : Board.GithubSyncErrors.REPOSITORY_NOT_ACCESSIBLE,
    };
  }
};

// 그사이 연결이 바뀌었으면 새 연결의 값을 덮어쓰지 않는다(null)
const saveBoard = async (board, values) => {
  const updatedBoard = await Board.qm.updateOne(
    {
      id: board.id,
      githubRepository: board.githubRepository,
      // Waterline 은 조건의 Date 객체를 빈 조건으로 읽는다
      githubLinkedAt: board.githubLinkedAt && new Date(board.githubLinkedAt).toISOString(),
    },
    values,
  );

  if (updatedBoard) {
    sails.sockets.broadcast(`board:${board.id}`, 'boardUpdate', {
      item: updatedBoard,
    });
  }

  return updatedBoard;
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

    const { githubRepository, syncError: repositoryError } = await checkRepository(board, client);
    const actorUser = board.githubLinkedByUserId
      ? await User.qm.getOneById(board.githubLinkedByUserId)
      : null;
    const isActorUnavailable = !actorUser || actorUser.isDeactivated;
    const syncError =
      repositoryError ||
      (isActorUnavailable ? Board.GithubSyncErrors.LINKED_USER_UNAVAILABLE : null);
    // 이전 버전에서 연결한 보드는 저장소 id 가 없어 지금 저장소로 채운다. 그 버전은 이름으로만 카드를 골라
    // 이름이 다른 같은 저장소 카드의 변경을 놓친 채 조회 시각을 넘겼을 수 있어, 처음 조회처럼 거슬러 본다.
    const isRepositoryIdMissing =
      !board.githubRepositoryId && !!githubRepository && Number.isInteger(githubRepository.id);

    // 카드는 저장한 보드로 고른다(이번에 채운 저장소 id 로 봐야 이름이 다른 같은 저장소 카드도 받는다)
    const linkedBoard =
      syncError !== board.githubSyncError || isRepositoryIdMissing
        ? await saveBoard(board, {
            githubSyncError: syncError,
            ...(isRepositoryIdMissing && {
              githubRepositoryId: String(githubRepository.id),
              githubSyncedAt: null,
            }),
          })
        : board;

    if (!linkedBoard) {
      return { isCompleted: false };
    }

    if (isBlockingSyncError(syncError)) {
      sails.log.warn(`[github-sync] ${repository}: 동기화 멈춤 (${syncError})`);
      return { isCompleted: false };
    }

    // 저장소 id 를 아직 모르면(GitHub 응답에 정수 id 가 없음) 카드 동기화가 모두 기다리므로 조회 시각을 넘기지 않는다
    if (!linkedBoard.githubRepositoryId) {
      sails.log.warn(`[github-sync] ${repository}: 저장소 id 를 알 수 없어 이번 주기를 건너뜀`);
      return { isCompleted: false };
    }

    const project = await Project.qm.getOneById(board.projectId);
    const lists = await List.qm.getByBoardId(board.id);
    const cards = await Card.qm.getByBoardId(board.id);
    const since = new Date(getSinceTime(linkedBoard, cards) - SINCE_OVERLAP_MS).toISOString();

    // 목록 조회가 실패하면 그대로 던진다. 조회 시각을 저장하지 않으므로 다음 주기에 같은 구간을 다시 본다.
    const { issues, resumeSince } = await client.listIssuesSince(repository, since);

    const remoteIssues = { board: linkedBoard, issueByNumber: _.keyBy(issues, 'number') };
    const listById = _.keyBy(lists, 'id');
    const jobs = cards
      .map((card) => ({ card, remoteIssue: findRemoteIssue(card, remoteIssues) }))
      .filter(({ card, remoteIssue }) =>
        needsSync({ card, list: listById[card.listId], board: linkedBoard, remoteIssue }),
      );

    let isCompleted = true;
    let canCreateIssue = true;

    // GitHub 2차 한도 권고에 따라 변경 요청을 동시에 보내지 않는다
    // eslint-disable-next-line no-restricted-syntax
    for (const { card, remoteIssue } of jobs) {
      // 주기 도중 연결을 끊거나 다른 저장소로 바꿨으면 옛 저장소에 쓰지 않도록 멈춘다
      // eslint-disable-next-line no-await-in-loop
      const currentBoard = await Board.qm.getOneById(board.id);

      if (!currentBoard || !isSameLink(currentBoard, board)) {
        sails.log.info(`[github-sync] ${repository}: 주기 도중 연결이 바뀌어 멈춤`);
        return { isCompleted: false };
      }

      try {
        // eslint-disable-next-line no-await-in-loop
        await sails.helpers.githubSync.syncCard.with({
          board: currentBoard,
          project,
          client,
          cardId: card.id,
          actorUser: actorUser || undefined,
          remoteIssue,
          canCreateIssue,
          // 목록을 상한까지만 받았으면 못 본 이슈는 그사이 GitHub 에서 바뀌었을 수 있다(다 받은 다음 주기에 보낸다)
          isIssueStateKnown: !resumeSince || !!remoteIssue,
        });
      } catch (error) {
        // 남은 카드도 같은 이유로 실패할 테니(요청마다 타임아웃이 쌓인다) 이번 주기를 접는다
        if (error.isRateLimited || error.isNetworkError) {
          sails.log.warn(`[github-sync] ${repository}: ${error.message}, 이번 주기를 건너뜀`);
          return { isCompleted: false };
        }

        // 토큰에 이슈 쓰기 권한이 없으면 남은 카드도 같은 이유로 실패하니 이번 주기에는 만들지 않는다.
        // 이슈 없는 카드는 조회 구간과 상관없이 찾으므로 조회 시각은 그대로 저장한다.
        if (error.isIssueCreationForbidden) {
          canCreateIssue = false;
          sails.log.warn(
            `[github-sync] ${repository}: ${error.message}, 이번 주기에는 이슈를 만들지 않음`,
          );
        } else {
          // 받아온 변경을 반영하지 못했을 수 있으니 조회 시각을 저장하지 않는다
          isCompleted = false;
          sails.log.error(`[github-sync] 카드 ${card.id} 동기화 실패: ${error.message}`);
        }
      }

      // 주기 도중 관리자가 토큰을 지웠으면 남은 카드는 보내지 않는다. 방금 카드도 건너뛰었을 수 있어(sync-card 가
      // 토큰을 다시 본다) 받아온 변경을 버리지 않게 조회 시각은 넘기지 않는다.
      // eslint-disable-next-line no-await-in-loop
      if (!(await sails.helpers.githubSync.getToken())) {
        sails.log.info(`[github-sync] ${repository}: 주기 도중 토큰이 지워져 멈춤`);
        return { isCompleted: false };
      }
    }

    if (!isCompleted) {
      return { isCompleted };
    }

    // 목록 상한에 걸려 다 못 받았으면 다음 주기는 이어 받을 시각부터 정확히 받는다. 다음 주기가 겹침(5분)을
    // 빼므로 그만큼 더해 둔다(그대로 두면 5분 안에 1,000건 넘게 바뀐 구간에서 같은 앞부분만 계속 읽는다).
    const updatedBoard = await saveBoard(board, {
      githubSyncedAt: resumeSince
        ? new Date(Date.parse(resumeSince) + SINCE_OVERLAP_MS).toISOString()
        : startedAt.toISOString(),
    });

    return { isCompleted: !!updatedBoard };
  },
};
