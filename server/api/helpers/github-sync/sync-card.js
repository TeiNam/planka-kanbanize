/**
 * 카드 하나를 GitHub 이슈와 맞춘다. 주기 작업(sync-board)과 카드 훅(schedule-card-sync)이 같이 쓴다.
 * 설계: .kiro/specs/github-issue-sync/design.md 4·5장
 */

const {
  IssueStates,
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
} = require('../../../utils/github-sync');
const { GithubApiError } = require('../../../utils/github-client');
const { createExclusiveRunner } = require('../../../utils/run-exclusive');

// 훅과 주기 작업이 같은 카드를 동시에 다루면 이슈가 두 번 만들어지거나 서로 덮어쓴다
const runExclusive = createExclusiveRunner();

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

const isCreatedAfterLink = (card, board) =>
  !!board.githubLinkedAt &&
  new Date(card.createdAt).getTime() >= new Date(board.githubLinkedAt).getTime();

// 연결 이전 카드는 게시 대상이 아니고, 서명이 맞는 표식만 우리가 이 카드로 만든 이슈다
const isRecoverableIssue = (card, board, remoteIssue) =>
  isCreatedAfterLink(card, board) &&
  extractCardIdFromBody(remoteIssue.body, sails.config.session.secret) === card.id;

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

const saveGithubIssue = async (card, githubIssue) => {
  const { card: updatedCard } = await Card.qm.updateOne(card.id, { githubIssue });

  if (!updatedCard) {
    return card;
  }

  // GitHub 요청 중에 카드가 다른 보드로 갔을 수 있어, 읽어 둔 보드가 아니라 지금 보드에 알린다
  sails.sockets.broadcast(`board:${updatedCard.boardId}`, 'cardUpdate', {
    item: updatedCard,
  });

  return updatedCard;
};

const ingestRemoteIssue = async (card, { board, repository, remoteIssue, desiredState }) => {
  if (!remoteIssue || isStaleIssue(remoteIssue, card.githubIssue)) {
    return card;
  }

  if (!card.githubIssue) {
    if (!isRecoverableIssue(card, board, remoteIssue)) {
      return card;
    }

    // 이슈를 만든 직후 번호를 저장하지 못한 경우: 본문 표식으로 연결을 복구한다.
    // 막 만든 이슈이므로 카드 리스트를 따른다(반영 대기 없음).
    return saveGithubIssue(card, {
      repository,
      number: remoteIssue.number,
      state: normalizeIssueState(remoteIssue),
      pending: false,
      contentHash: null,
      updatedAt: remoteIssue.updated_at,
    });
  }

  if (
    remoteIssue.number !== card.githubIssue.number ||
    normalizeIssueState(remoteIssue) === card.githubIssue.state
  ) {
    return card;
  }

  return saveGithubIssue(card, absorbIssue(card.githubIssue, remoteIssue, desiredState));
};

const createIssueIfMissing = async (card, { board, repository, client }) => {
  if (card.githubIssue || !isCreatedAfterLink(card, board)) {
    return card;
  }

  const issue = await client.createIssue(repository, buildIssueContent(card));

  // 응답은 외부 데이터다. 번호 없이 저장하면 링크가 영영 깨지므로 기록만 하고 넘긴다(표식으로 나중에 복구).
  if (!Number.isInteger(issue && issue.number)) {
    throw new GithubApiError({
      method: 'POST',
      path: `/repos/${repository}/issues`,
      status: 'invalid-response',
    });
  }

  return saveGithubIssue(card, {
    repository,
    number: issue.number,
    state: IssueStates.OPEN,
    pending: false,
    contentHash: buildContentHash(card),
    updatedAt: issue.updated_at,
  });
};

const pushContentIfChanged = async (card, { repository, client, desiredState }) => {
  const contentHash = buildContentHash(card);

  if (contentHash === card.githubIssue.contentHash) {
    return card;
  }

  const issue = await client.updateIssue(
    repository,
    card.githubIssue.number,
    buildIssueContent(card),
  );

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
  const { repository, client, desiredState } = context;
  const action = decideStateAction({ desiredState, githubIssue: card.githubIssue });

  switch (action) {
    case 'clearPending':
      return saveGithubIssue(card, { ...card.githubIssue, pending: false });
    case 'patchGithub': {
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
  isListChanged,
}) => {
  let card = await Card.qm.getOneById(cardId);

  if (!card || card.boardId !== boardId) {
    return null;
  }

  // 앞 작업을 기다리는 사이 연결이 끊기거나 바뀌었을 수 있어, 카드를 읽은 뒤 보드를 다시 읽는다
  const board = await Board.qm.getOneById(boardId);

  if (!board || !board.githubRepository) {
    return card;
  }

  const repository = board.githubRepository;

  // 다른 저장소의 이슈(보드를 옮겼거나 연결을 바꾼 경우)는 링크만 남기고 건드리지 않는다
  if (card.githubIssue && card.githubIssue.repository !== repository) {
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
  };

  try {
    card = await ingestRemoteIssue(card, context);
    card = await createIssueIfMissing(card, context);

    if (!card.githubIssue) {
      return card;
    }

    // 반영 대기 중에 사람이 옮기면 그 뒤로는 Planka 를 따른다
    if (isListChanged && card.githubIssue.pending) {
      card = await saveGithubIssue(card, { ...card.githubIssue, pending: false });
    }

    // 내용 PATCH 응답으로 알게 된 상태까지 반영한 뒤 상태를 판단한다
    card = await pushContentIfChanged(card, context);
    card = await applyStateAction(card, context);
  } catch (error) {
    if (error instanceof GithubApiError && !error.isRateLimited) {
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
    isListChanged: {
      type: 'boolean',
      defaultsTo: false,
    },
  },

  async fn(inputs) {
    return runExclusive(inputs.cardId, () => syncCard(inputs));
  },
};
