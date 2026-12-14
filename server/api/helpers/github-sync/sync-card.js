/**
 * 카드 하나를 GitHub 이슈와 맞춘다. 주기 작업(sync-board)과 카드 훅(schedule-card-sync)이 같이 쓴다.
 * 설계: .kiro/specs/github-issue-sync/design.md 4·5장
 */

const {
  IssueStates,
  SINCE_OVERLAP_MS,
  getDesiredIssueState,
  normalizeIssueState,
  toIssueStatePatch,
  decideStateAction,
  pickTargetList,
  buildIssueTitle,
  buildIssueBody,
  extractCardIdFromBody,
  buildContentHash,
  getTopPosition,
  isStaleIssue,
  isCreatedAfterLink,
  pickOriginalIssue,
  isSameRepository,
  getRepositorySyncError,
  isBlockingSyncError,
  isSameLink,
} = require('../../../utils/github-sync');
const { GithubApiError } = require('../../../utils/github-client');
const { createExclusiveRunner } = require('../../../utils/run-exclusive');

// 카드 동기화는 프로세스 안에서 한 번에 하나만 돈다. 훅과 주기 작업이 같은 카드를 동시에 다루면
// 이슈가 두 번 만들어지거나 서로 덮어쓰고, 여러 카드의 변경 요청이 겹치면 GitHub 2차 한도에 걸린다.
const runExclusive = createExclusiveRunner();
const EXCLUSIVE_KEY = 'github-sync';

const buildCardUrl = (card) => `${sails.config.custom.baseUrl}/cards/${card.id}`;

const buildIssueContent = (card) => ({
  title: buildIssueTitle(card.name),
  body: buildIssueBody({
    cardId: card.id,
    description: card.description,
    cardUrl: buildCardUrl(card),
    secret: sails.config.session.secret,
  }),
});

// 연결 이전 카드는 게시 대상이 아니고, 서명이 맞는 표식만 우리가 이 카드로 만든 이슈다
const isRecoverableIssue = (card, board, remoteIssue) =>
  isCreatedAfterLink(card, board) &&
  extractCardIdFromBody(remoteIssue.body, sails.config.session.secret) === card.id;

// 저장소 쪽 오류(404·권한 등)는 기록만 하고 넘어간다. rate limit·네트워크 오류는 주기를 멈추도록 던진다.
const isSkippableError = (error) => error instanceof GithubApiError && !error.isRateLimited;

// 공개 동의 없이 연결한 보드는 GitHub 에 쓰기 전에 저장소를 다시 본다. 주기 검사 사이에 공개로 바뀌었으면
// 동의 없이 카드 내용이 공개된다. 주기 작업은 주기를 시작할 때 이미 봤다(isRepositoryChecked). 한 번 실행에 한 번만 묻는다.
const createWriteCheck = ({ board, client, isRepositoryChecked }) => {
  let check = isRepositoryChecked || board.githubPublicConfirmed ? Promise.resolve(true) : null;

  return () => {
    check =
      check ||
      client
        .getRepository(board.githubRepository)
        .then(
          (githubRepository) =>
            !isBlockingSyncError(getRepositorySyncError(githubRepository, board)),
        );

    return check;
  };
};

// 표식을 찾는 사이(여러 페이지) 연결이 끊기거나 바뀌었거나 주기 작업이 동기화를 멈췄을 수 있다
const isStillLinked = async (board) => {
  const currentBoard = await Board.qm.getOneById(board.id);

  return (
    !!currentBoard &&
    isSameLink(currentBoard, board) &&
    !isBlockingSyncError(currentBoard.githubSyncError)
  );
};

// GitHub 응답(조회·수정)으로 알게 된 이슈 상태를 반영한다. GitHub 쪽이 바뀌었고 리스트와 다르면 반영 대기.
const absorbIssue = (githubIssue, issue, desiredState) => {
  const state = normalizeIssueState(issue);
  const isChanged = state !== githubIssue.state;

  return {
    ...githubIssue,
    state,
    pending: isChanged ? desiredState !== null && desiredState !== state : githubIssue.pending,
    updatedAt: issue.updated_at,
  };
};

// 카드를 읽은 뒤(GitHub 응답을 기다리는 사이) 사람이 옮겼는지. 사람이 옮기면 cards.updateOne 이 반영 대기도 끈다.
const isMovedSince = (current, card) =>
  current.listId !== card.listId || !_.isEqual(current.githubIssue, card.githubIssue);

const saveGithubIssue = async (card, githubIssue) => {
  const current = await Card.qm.getOneById(card.id);

  if (!current) {
    return card;
  }

  // 그사이 사람이 옮겼으면 그 이동을 따른다(반영 대기를 되살리지 않는다). 그 이동의 훅이 새 리스트로 다시 맞춘다.
  const { card: updatedCard } = await Card.qm.updateOne(card.id, {
    githubIssue: isMovedSince(current, card) ? { ...githubIssue, pending: false } : githubIssue,
  });

  if (!updatedCard) {
    return card;
  }

  // GitHub 요청 중에 카드가 다른 보드로 갔을 수 있어, 읽어 둔 보드가 아니라 지금 보드에 알린다
  sails.sockets.broadcast(`board:${updatedCard.boardId}`, 'cardUpdate', {
    item: updatedCard,
  });

  return updatedCard;
};

const isSameSecond = (remoteIssue, githubIssue) =>
  new Date(remoteIssue.updated_at).getTime() === new Date(githubIssue.updatedAt).getTime();

const ingestRemoteIssue = async (card, context) => {
  const { board, repository, client, desiredState } = context;
  let { remoteIssue } = context;

  if (!remoteIssue || isStaleIssue(remoteIssue, card.githubIssue)) {
    return card;
  }

  if (!card.githubIssue) {
    if (!isRecoverableIssue(card, board, remoteIssue)) {
      return card;
    }

    // 이슈를 만든 직후 번호를 저장하지 못한 경우: 본문 표식으로 연결을 복구한다.
    // 우리가 만든 이슈는 열린 채로 시작하므로, 그 뒤 GitHub 에서 바뀐 상태는 다른 변경처럼 반영 대기로 받는다.
    const createdIssue = {
      repository,
      repositoryId: board.githubRepositoryId || null,
      number: remoteIssue.number,
      state: IssueStates.OPEN,
      pending: false,
      contentHash: null,
    };

    return saveGithubIssue(card, absorbIssue(createdIssue, remoteIssue, desiredState));
  }

  if (
    remoteIssue.number !== card.githubIssue.number ||
    normalizeIssueState(remoteIssue) === card.githubIssue.state
  ) {
    return card;
  }

  // updated_at 은 초 단위라 같은 초에 상태만 다르면 어느 쪽이 나중인지 모른다(우리가 그 초에 바꾸기 전에 받아 둔
  // 목록일 수도, 만든 그 초에 자동화가 닫았을 수도 있다). 이슈를 다시 읽어 지금 상태를 따른다.
  if (isSameSecond(remoteIssue, card.githubIssue)) {
    remoteIssue = await client.getIssue(repository, remoteIssue.number);

    if (normalizeIssueState(remoteIssue) === card.githubIssue.state) {
      return card;
    }
  }

  return saveGithubIssue(card, absorbIssue(card.githubIssue, remoteIssue, desiredState));
};

// 앞선 생성 요청이 GitHub 에는 닿았는데 응답을 못 받았을 수 있다(타임아웃 등). 만들기 전에 표식으로 찾는다.
// shortcut: 카드를 만든 뒤 바뀐 이슈가 목록 상한(1000개)을 넘으면 못 찾고 새로 만든다. 그만큼 바쁜 저장소면 검색 API 로.
const findCreatedIssue = async (card, { repository, client }) => {
  const { issues } = await client.listIssuesSince(
    repository,
    new Date(new Date(card.createdAt).getTime() - SINCE_OVERLAP_MS).toISOString(),
  );
  const markedIssues = issues.filter(
    (issue) => extractCardIdFromBody(issue.body, sails.config.session.secret) === card.id,
  );

  return pickOriginalIssue(markedIssues, card.createdAt);
};

const createIssueIfMissing = async (card, context) => {
  const { board, repository, client, canCreateIssue } = context;

  if (card.githubIssue || !isCreatedAfterLink(card, board) || !canCreateIssue) {
    return card;
  }

  const createdIssue = await findCreatedIssue(card, context);

  if (createdIssue) {
    return ingestRemoteIssue(card, { ...context, remoteIssue: createdIssue });
  }

  if (!(await isStillLinked(board)) || !(await context.canWrite())) {
    return card;
  }

  let issue;

  try {
    issue = await client.createIssue(repository, buildIssueContent(card));
  } catch (error) {
    // 쓰기 권한이 없는 토큰이면 카드마다 같은 실패가 되풀이되므로, 건너뛰지 않고 주기 작업에 알린다
    if (error instanceof GithubApiError && error.status === 403 && !error.isRateLimited) {
      throw Object.assign(new Error(`이슈를 만들 권한이 없음: ${error.message}`), {
        cause: error,
        isIssueCreationForbidden: true,
      });
    }

    throw error;
  }

  return saveGithubIssue(card, {
    repository,
    repositoryId: board.githubRepositoryId || null,
    number: issue.number,
    state: IssueStates.OPEN,
    pending: false,
    contentHash: buildContentHash(card),
    updatedAt: issue.updated_at,
  });
};

const pushContentIfChanged = async (card, { repository, client, desiredState, canWrite }) => {
  const contentHash = buildContentHash(card);

  if (contentHash === card.githubIssue.contentHash || !(await canWrite())) {
    return card;
  }

  let issue;

  try {
    issue = await client.updateIssue(repository, card.githubIssue.number, buildIssueContent(card));
  } catch (error) {
    if (!isSkippableError(error)) {
      throw error;
    }

    // 내용을 못 보내도(쓰기 권한이 빠진 토큰 등) 이미 알게 된 GitHub 상태는 이어서 반영한다
    sails.log.error(`[github-sync] 카드 ${card.id} 내용 반영 실패: ${error.message}`);
    return card;
  }

  return saveGithubIssue(card, {
    ...absorbIssue(card.githubIssue, issue, desiredState),
    contentHash,
  });
};

// 다시 열림 대상: 카드가 마지막으로 떠난 열린 리스트(같은 보드에 남아 있는 것)
const findLastOpenListId = async (card, lists) => {
  const listById = _.keyBy(lists, 'id');
  const movements = await CardMovementLog.qm.getByCardId(card.id);
  const movement = _.findLast(movements, ({ fromListId }) => {
    const fromList = listById[fromListId];
    return !!fromList && [List.Types.BACKLOG, List.Types.TASK].includes(fromList.type);
  });

  return movement ? movement.fromListId : null;
};

const moveCard = async (card, { board, project, lists, list, actorUser }) => {
  const { githubIssue } = card;

  if (!actorUser || actorUser.isDeactivated) {
    sails.log.warn(`[github-sync] 카드 ${card.id} 이동 대기: 연결한 사용자가 없거나 비활성`);
    return card;
  }

  const lastOpenListId =
    githubIssue.state === IssueStates.OPEN ? await findLastOpenListId(card, lists) : null;
  const targetList = pickTargetList({
    lists,
    currentList: list,
    issueState: githubIssue.state,
    lastOpenListId,
  });

  if (!targetList) {
    sails.log.warn(`[github-sync] 카드 ${card.id} 이동 대기: 옮길 리스트 없음`);
    return card;
  }

  const cardsInTargetList = await Card.qm.getByListId(targetList.id);

  try {
    // 리스트와 이슈 상태를 한 번에 저장해야 이 이동이 GitHub 를 다시 부르지 않는다
    return await sails.helpers.cards.updateOne.with({
      project,
      board,
      list,
      record: card,
      values: {
        list: targetList,
        position: getTopPosition(cardsInTargetList.map(({ position }) => position)),
        githubIssue: {
          ...githubIssue,
          pending: false,
        },
      },
      actorUser,
    });
  } catch (error) {
    // 블로커·WIP 한도 등으로 막히면 반영 대기를 유지하고 다음 주기에 다시 시도한다
    sails.log.warn(
      `[github-sync] 카드 ${card.id} 이동 대기: ${error.exit || error.code || error.name}`,
    );
    return card;
  }
};

const applyStateAction = async (card, context) => {
  const { repository, client, desiredState, canWrite } = context;
  const action = decideStateAction({ desiredState, githubIssue: card.githubIssue });

  switch (action) {
    case 'clearPending':
      return saveGithubIssue(card, { ...card.githubIssue, pending: false });
    case 'patchGithub': {
      // 이슈의 지금 상태를 모르면(주기 작업이 목록을 다 받지 못함) 그사이 GitHub 변경을 덮을 수 있어 미룬다
      if (!context.isIssueStateKnown || !(await canWrite())) {
        return card;
      }

      const issue = await client.updateIssue(
        repository,
        card.githubIssue.number,
        toIssueStatePatch(desiredState),
      );

      return saveGithubIssue(card, absorbIssue(card.githubIssue, issue, desiredState));
    }
    case 'movePlanka':
      return moveCard(card, context);
    default:
      return card;
  }
};

const syncCard = async ({
  cardId,
  board: { id: boardId },
  project,
  lists,
  actorUser,
  client,
  remoteIssue,
  isRepositoryChecked,
  isIssueStateKnown,
  canCreateIssue,
}) => {
  let card = await Card.qm.getOneById(cardId);

  if (!card || card.boardId !== boardId) {
    return null;
  }

  // 앞 작업을 기다리는 사이 연결이 끊기거나 바뀌었거나, 주기 작업이 저장소 문제(공개 전환 등)를 찾아
  // 동기화를 멈췄을 수 있어 카드를 읽은 뒤 보드를 다시 읽는다
  const board = await Board.qm.getOneById(boardId);

  if (!board || !board.githubRepository || isBlockingSyncError(board.githubSyncError)) {
    return card;
  }

  const repository = board.githubRepository;

  // 다른 저장소의 이슈(보드를 옮겼거나, 연결을 바꿨거나, 같은 이름의 다른 저장소로 다시 연결한 경우)는
  // 링크만 남기고 건드리지 않는다
  if (card.githubIssue && !isSameRepository(card.githubIssue, board)) {
    return card;
  }

  const list = lists.find(({ id }) => id === card.listId);

  if (!list) {
    return card;
  }

  const context = {
    board,
    project,
    lists,
    list,
    actorUser,
    client,
    repository,
    remoteIssue,
    desiredState: getDesiredIssueState(list.type),
    canWrite: createWriteCheck({ board, client, isRepositoryChecked }),
    isIssueStateKnown,
    canCreateIssue,
  };

  try {
    card = await ingestRemoteIssue(card, context);
    card = await createIssueIfMissing(card, context);

    if (!card.githubIssue) {
      return card;
    }

    // 내용 PATCH 응답으로 알게 된 상태까지 반영한 뒤 상태를 판단한다
    card = await pushContentIfChanged(card, context);

    // GitHub 응답을 기다리는 사이 사람이 옮겼으면 옛 리스트로 상태를 정하지 않는다(그 이동의 훅이 다시 맞춘다)
    const current = await Card.qm.getOneById(card.id);

    if (!current || current.listId !== list.id || isMovedSince(current, card)) {
      return current;
    }

    card = await applyStateAction(card, context);
  } catch (error) {
    if (isSkippableError(error)) {
      sails.log.error(`[github-sync] 카드 ${card.id}: ${error.message}`);
      return card;
    }

    throw error;
  }

  return card;
};

module.exports = {
  inputs: {
    cardId: {
      type: 'string',
      required: true,
    },
    board: {
      type: 'ref',
      required: true,
    },
    project: {
      type: 'ref',
      required: true,
    },
    lists: {
      type: 'ref',
      required: true,
    },
    actorUser: {
      type: 'ref',
    },
    client: {
      type: 'ref',
      required: true,
    },
    remoteIssue: {
      type: 'ref',
    },
    isRepositoryChecked: {
      type: 'boolean',
      defaultsTo: false,
    },
    isIssueStateKnown: {
      type: 'boolean',
      defaultsTo: true,
    },
    canCreateIssue: {
      type: 'boolean',
      defaultsTo: true,
    },
  },

  async fn(inputs) {
    return runExclusive(EXCLUSIVE_KEY, () => syncCard(inputs));
  },
};
