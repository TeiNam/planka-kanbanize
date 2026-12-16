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
// 이슈 정보를 저장하려는 순간 카드가 옮겨지면 다시 읽어 저장한다(그만큼 연달아 옮겨지면 포기)
const MAX_SAVE_ATTEMPTS = 3;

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

// 저장소 쪽 오류(404·권한 등)와 GitHub 장애(5xx)는 기록만 하고 넘어간다(보내지 못한 쓰기는 다음 주기·훅이 다시
// 보낸다). rate limit·네트워크 오류는 던진다(주기 작업이 이번 주기를 접는다). 받아 둔 GitHub 변경을 잃을 수 있는
// 실패는 일반 Error 로 던진다(getIssueOrThrow·saveGithubIssue).
const isSkippableError = (error) => error instanceof GithubApiError && !error.isRateLimited;

// 지금 보드가 이 작업을 잡은 연결 그대로이고 동기화가 멈추지 않았는지
const isLinkActive = (currentBoard, board) =>
  !!currentBoard &&
  isSameLink(currentBoard, board) &&
  !isBlockingSyncError(currentBoard.githubSyncError);

// GitHub 에 쓰기 직전마다 본다. 응답을 기다리는 사이 연결이 끊기거나 바뀌었거나, 주기 작업이 동기화를 멈췄거나,
// 이슈는 작업이 시작된 카드만 연다: 지금 작업 리스트에 있거나, 작업 리스트를 거쳐 완료·취소한 카드(동기화가 멈춘 사이
// 끝낸 작업도 기록을 남긴다). 백로그로 되돌아간 카드는 다음에 작업 리스트로 들어갈 때까지 보류한다.
const isIssueCreatableList = (list) =>
  [List.Types.TASK, List.Types.CLOSED, List.Types.DISCARD].includes(list.type);

// 작업(task) 리스트를 거친 카드인지. 이동 기록의 출발·도착을 지금 이 보드의 리스트 종류로 본다
const hasEnteredTaskList = async (card, { list, lists }) => {
  if (list.type === List.Types.TASK) {
    return true;
  }

  const taskListIds = new Set(
    lists.filter(({ type }) => type === List.Types.TASK).map(({ id }) => id),
  );
  const movements = await CardMovementLog.qm.getByCardId(card.id);

  return movements.some(
    ({ fromListId, toListId }) => taskListIds.has(fromListId) || taskListIds.has(toListId),
  );
};

// 카드가 다른 보드로 갔을 수 있다. 저장소(공개 전환·이름 재사용·보관 등)는 한 번 실행에 한 번 묻는다
// (주기를 시작할 때 본 결과나 공개 동의만 믿으면 그 뒤 바뀐 저장소에 카드 내용을 쓴다).
// 저장소를 묻는 사이에도 연결이 끊길 수 있어 DB 는 GitHub 응답 뒤에 읽는다.
const createWriteCheck = ({ board, cardId, client }) => {
  let repositoryCheck = null;

  return async ({ requireCreatableList = false } = {}) => {
    repositoryCheck =
      repositoryCheck ||
      client
        .getRepository(board.githubRepository)
        .then(
          (githubRepository) =>
            !isBlockingSyncError(getRepositorySyncError(githubRepository, board)),
        );

    if (!(await repositoryCheck)) {
      return false;
    }

    const [currentBoard, currentCard] = await Promise.all([
      Board.qm.getOneById(board.id),
      Card.qm.getOneById(cardId),
    ]);

    if (!isLinkActive(currentBoard, board) || !currentCard || currentCard.boardId !== board.id) {
      return false;
    }

    if (!requireCreatableList) {
      return true;
    }

    const currentList = await List.qm.getOneById(currentCard.listId, { boardId: board.id });
    return !!currentList && isIssueCreatableList(currentList);
  };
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

// GitHub 응답을 기다리는 사이 사람이 옮겼을 수 있어, 지금 카드와 그 리스트로 저장할 값을 다시 만들고(build)
// 그사이 또 옮겨지지 않았을 때만 쓴다. 옮긴 이동이 끈 반영 대기를 되살리지도, 그 뒤에 알게 된 GitHub 변경을
// 지우지도 않는다.
const saveGithubIssue = async (card, build, attemptsLeft = MAX_SAVE_ATTEMPTS) => {
  const current = await Card.qm.getOneById(card.id);

  if (!current) {
    return card;
  }

  // 넘기면 주기 작업이 이 카드를 맞춘 것으로 보고 조회 시각을 저장해 받아 둔 GitHub 변경을 잃는다
  if (attemptsLeft === 0) {
    throw new Error(`카드 ${card.id}: 계속 옮겨지는 중이라 이슈 정보를 저장하지 못함`);
  }

  const list = await List.qm.getOneById(current.listId);
  const { card: updatedCard } = await Card.qm.updateOne(
    { id: current.id, listId: current.listId },
    { githubIssue: build(current.githubIssue, list ? getDesiredIssueState(list.type) : null) },
  );

  if (!updatedCard) {
    return saveGithubIssue(card, build, attemptsLeft - 1);
  }

  // GitHub 요청 중에 카드가 다른 보드로 갔을 수 있어, 읽어 둔 보드가 아니라 지금 보드에 알린다
  sails.sockets.broadcast(`board:${updatedCard.boardId}`, 'cardUpdate', {
    item: updatedCard,
  });

  return updatedCard;
};

// 저장소 id 가 없는 옛 링크(이전 버전에서 저장)는 같은 이름을 다시 쓴 다른 저장소의 이슈일 수 있다. 이슈의
// 서명 표식이 이 카드 것일 때만 지금 저장소 id 를 채우고 이어 가고, 아니면 null(건드리지 않는다).
// 주기 작업이 받아 둔 목록에 그 이슈가 있으면 그 본문을 쓴다(따로 읽다 실패해 받아 둔 변경을 놓치지 않는다).
// id 로 같은 저장소인데 이름이 다르면 저장소 이름이 바뀐 것이라 지금 이름으로 고친다.
const confirmIssueRepository = async (card, { board, repository, client, remoteIssue }) => {
  const { githubIssue } = card;

  if (!githubIssue) {
    return card;
  }

  if (githubIssue.repositoryId) {
    return githubIssue.repository === repository
      ? card
      : saveGithubIssue(card, (currentIssue) => ({ ...currentIssue, repository }));
  }

  const issue =
    remoteIssue && remoteIssue.number === githubIssue.number
      ? remoteIssue
      : await client.getIssue(repository, githubIssue.number);

  if (extractCardIdFromBody(issue.body, sails.config.session.secret) !== card.id) {
    sails.log.warn(
      `[github-sync] 카드 ${card.id}: 링크한 이슈의 표식이 이 카드 것이 아니어서(다른 저장소일 수 있음) 건너뜀`,
    );
    return null;
  }

  return saveGithubIssue(card, (currentIssue) => ({
    ...currentIssue,
    repository,
    repositoryId: board.githubRepositoryId,
  }));
};

const isSameSecond = (remoteIssue, githubIssue) =>
  new Date(remoteIssue.updated_at).getTime() === new Date(githubIssue.updatedAt).getTime();

// 받아 둔 변경을 판단하려고 이슈를 다시 읽다 실패하면 건너뛰지 않고 던진다. 건너뛰면 주기 작업이 조회 시각을 저장해
// 그 변경을 잃는다(일반 Error 라 건너뛰는 오류로 보지 않는다). GitHub 장애(5xx)뿐 아니라 토큰을 바꾸는 사이 옛 토큰으로
// 나간 요청(401), 저장소를 못 보는 새 토큰(404)도 그렇다. rate limit 은 그대로 던져 주기 작업이 이번 주기를 접게 한다.
const getIssueOrThrow = async (client, repository, number) => {
  try {
    return await client.getIssue(repository, number);
  } catch (error) {
    if (error instanceof GithubApiError && !error.isRateLimited) {
      throw Object.assign(new Error(error.message), { cause: error });
    }

    throw error;
  }
};

const ingestRemoteIssue = async (card, context) => {
  const { board, repository, client } = context;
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
      repositoryId: board.githubRepositoryId,
      number: remoteIssue.number,
      state: IssueStates.OPEN,
      pending: false,
      contentHash: null,
    };

    return saveGithubIssue(card, (currentIssue, desiredState) =>
      absorbIssue(createdIssue, remoteIssue, desiredState),
    );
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
    remoteIssue = await getIssueOrThrow(client, repository, remoteIssue.number);

    if (normalizeIssueState(remoteIssue) === card.githubIssue.state) {
      return card;
    }
  }

  return saveGithubIssue(card, (currentIssue, desiredState) =>
    absorbIssue(currentIssue, remoteIssue, desiredState),
  );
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

  // 작업 리스트를 거친 적 없는 후보(백로그에서 곧바로 완료·취소한 것 포함)는 GitHub 에 묻지도 않는다.
  // 묻기만 해도 주기마다 이슈 목록을 처음부터 훑어 호출 한도를 깎는다.
  // shortcut: 작업 리스트를 거쳤다가 이슈 없이 백로그로 돌아간 카드는 다시 작업에 들어갈 때까지 주기마다 표식을
  // 조회한다(응답을 잃은 이슈 복구용). 그런 카드가 많아지면 생성 시도 표식을 카드에 남겨 조회 대상을 좁힐 것.
  if (!(await hasEnteredTaskList(card, context))) {
    return card;
  }

  const createdIssue = await findCreatedIssue(card, context);

  if (createdIssue) {
    return ingestRemoteIssue(card, { ...context, remoteIssue: createdIssue });
  }

  // 응답을 못 받은 기존 이슈는 어느 리스트에서든 복구한다. 신규 생성 전에는 그사이 옮겼는지 다시 본다.
  if (
    !isIssueCreatableList(context.list) ||
    !(await context.canWrite({ requireCreatableList: true }))
  ) {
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

  return saveGithubIssue(card, () => ({
    repository,
    repositoryId: board.githubRepositoryId,
    number: issue.number,
    state: IssueStates.OPEN,
    pending: false,
    contentHash: buildContentHash(card),
    updatedAt: issue.updated_at,
  }));
};

const pushContentIfChanged = async (card, { repository, client, canWrite }) => {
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

  return saveGithubIssue(card, (currentIssue, desiredState) => ({
    ...absorbIssue(currentIssue, issue, desiredState),
    contentHash,
  }));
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
  // 연결한 사용자는 작업을 잡을 때(주기 작업은 주기 시작 때) 읽어 둔 것이라, 앞 작업이나 GitHub 응답을 기다리는
  // 사이 비활성됐을 수 있다. 비활성된 사용자 이름으로 옮기지 않도록 옮기기 직전에 다시 읽는다.
  const currentActorUser = actorUser && (await User.qm.getOneById(actorUser.id));

  if (!currentActorUser || currentActorUser.isDeactivated) {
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
      actorUser: currentActorUser,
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
      return saveGithubIssue(card, (currentIssue) => ({ ...currentIssue, pending: false }));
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

      // 우리가 바꾼 상태라 반영 대기가 아니다. 그사이 사람이 옮겼으면 그 이동의 훅이 새 리스트로 다시 보낸다.
      return saveGithubIssue(card, (currentIssue) => ({
        ...currentIssue,
        state: normalizeIssueState(issue),
        pending: false,
        updatedAt: issue.updated_at,
      }));
    }
    case 'movePlanka':
      return moveCard(card, context);
    default:
      return card;
  }
};

// 리스트는 그때그때 읽는다. 작업이 잡힌 뒤 만든 리스트로 옮겼거나, GitHub 응답을 기다리는 사이 리스트 종류가
// 바뀌었거나 리스트가 (카드와 함께) 다른 보드로 갔을 수 있다. 카드의 리스트가 이 보드에 없으면 undefined.
const readListContext = async (board, card) => {
  const lists = await List.qm.getByBoardId(board.id);
  const list = lists.find(({ id }) => id === card.listId);

  return list && { lists, list, desiredState: getDesiredIssueState(list.type) };
};

const syncCard = async ({
  cardId,
  board: queuedBoard,
  project,
  actorUser,
  client,
  remoteIssue,
  isIssueStateKnown,
  canCreateIssue,
}) => {
  let card = await Card.qm.getOneById(cardId);

  if (!card || card.boardId !== queuedBoard.id) {
    return null;
  }

  // 앞 작업을 기다리는 사이 연결이 끊기거나 바뀌었거나(다시 연결하면 연결한 사용자도 바뀐다), 주기 작업이
  // 저장소 문제(공개 전환 등)를 찾아 동기화를 멈췄을 수 있어 카드를 읽은 뒤 보드를 다시 읽는다.
  // 연결이 바뀌었으면 새 연결의 훅·주기 작업이 맞춘다. 저장소 id 를 모르면(이전 버전에서 연결한 보드의 첫 주기 전)
  // 같은 이름을 다시 쓴 다른 저장소인지 확인할 수 없어, 주기 작업이 id 를 채울 때까지 기다린다.
  const board = await Board.qm.getOneById(queuedBoard.id);

  if (
    !board ||
    !board.githubRepository ||
    !board.githubRepositoryId ||
    !isSameLink(board, queuedBoard) ||
    isBlockingSyncError(board.githubSyncError)
  ) {
    return card;
  }

  const repository = board.githubRepository;

  // 다른 저장소의 이슈(보드를 옮겼거나, 연결을 바꿨거나, 같은 이름의 다른 저장소로 다시 연결한 경우)는
  // 링크만 남기고 건드리지 않는다
  if (card.githubIssue && !isSameRepository(card.githubIssue, board)) {
    return card;
  }

  const listContext = await readListContext(board, card);

  if (!listContext) {
    return card;
  }

  const context = {
    ...listContext,
    board,
    project,
    actorUser,
    client,
    repository,
    remoteIssue,
    canWrite: createWriteCheck({ board, cardId: card.id, client }),
    isIssueStateKnown,
    canCreateIssue,
  };

  try {
    const confirmedCard = await confirmIssueRepository(card, context);

    if (!confirmedCard) {
      return card;
    }

    card = await ingestRemoteIssue(confirmedCard, context);
    card = await createIssueIfMissing(card, context);

    if (!card.githubIssue) {
      return card;
    }

    // 내용 PATCH 응답으로 알게 된 상태까지 반영한 뒤 상태를 판단한다
    card = await pushContentIfChanged(card, context);

    // GitHub 응답을 기다리는 사이 사람이 옮겼으면 옛 리스트로 상태를 정하지 않는다(그 이동의 훅이 다시 맞춘다).
    // 그사이 리스트 종류가 바뀌었거나 리스트가 (카드와 함께) 다른 보드로 갔을 수 있어 리스트도 다시 읽는다.
    const current = await Card.qm.getOneById(card.id);

    if (!current || current.listId !== context.list.id || isMovedSince(current, card)) {
      return current;
    }

    const [currentBoard, currentListContext] = await Promise.all([
      Board.qm.getOneById(board.id),
      readListContext(board, current),
    ]);

    // 그사이 연결이 끊기거나 바뀌었거나 동기화가 멈췄으면 옛 연결의 이슈 상태로 카드를 옮기지 않는다(새 연결이 맞춘다)
    if (!isLinkActive(currentBoard, board) || !currentListContext) {
      return current;
    }

    card = await applyStateAction(card, { ...context, ...currentListContext });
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
