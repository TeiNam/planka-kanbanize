/**
 * GitHub 이슈 동기화의 순수 규칙. sails 없이 단위 테스트한다.
 * 설계: .kiro/specs/github-issue-sync/design.md 4·5장
 */

const crypto = require('crypto');

const { Types: ListTypes } = require('../api/models/List');
const { POSITION_GAP } = require('../constants');

const IssueStates = {
  OPEN: 'open',
  COMPLETED: 'completed',
  NOT_PLANNED: 'not_planned',
};

// 서버 시계와 GitHub 시계 차이, 목록 반영 지연을 덮기 위한 조회 겹침
const SINCE_OVERLAP_MS = 5 * 60 * 1000;
// GitHub 이슈 제목·본문 한도
const MAX_ISSUE_TITLE_LENGTH = 256;
const MAX_ISSUE_BODY_LENGTH = 65536;

const REPOSITORY_REGEX = /^[A-Za-z0-9-]{1,39}\/[A-Za-z0-9._-]{1,100}$/;
const CARD_MARKER_REGEX = /<!-- planka-card:(\d+):([0-9a-f]{16}) -->/g;
// 표식 서명 길이(hex 16자 = 64비트). 짐작으로 맞히기엔 충분하고 본문에 부담이 없다
const MARKER_SIGNATURE_LENGTH = 16;
const BODY_SEPARATOR = '\n\n---\n';
const TRUNCATION_NOTICE = '…\n\n(설명이 길어 잘렸습니다)';

const DESIRED_STATE_BY_LIST_TYPE = {
  [ListTypes.BACKLOG]: IssueStates.OPEN,
  [ListTypes.TASK]: IssueStates.OPEN,
  [ListTypes.CLOSED]: IssueStates.COMPLETED,
  [ListTypes.DISCARD]: IssueStates.NOT_PLANNED,
  [ListTypes.TRASH]: IssueStates.NOT_PLANNED,
};

const OPEN_LIST_TYPES = [ListTypes.BACKLOG, ListTypes.TASK];

const isValidRepository = (value) => {
  if (typeof value !== 'string' || !REPOSITORY_REGEX.test(value)) {
    return false;
  }

  // '.', '..'은 URL 경로에서 상위 경로로 해석되므로 거절한다
  const name = value.split('/')[1];
  return name !== '.' && name !== '..';
};

// archive 는 정리용 이동이라 이슈 상태를 바꾸지 않는다(null)
const getDesiredIssueState = (listType) => DESIRED_STATE_BY_LIST_TYPE[listType] || null;

const normalizeIssueState = ({ state, state_reason: stateReason }) => {
  if (state === 'open') {
    return IssueStates.OPEN;
  }

  return stateReason === 'not_planned' || stateReason === 'duplicate'
    ? IssueStates.NOT_PLANNED
    : IssueStates.COMPLETED;
};

const toIssueStatePatch = (issueState) =>
  issueState === IssueStates.OPEN
    ? { state: 'open' }
    : { state: 'closed', state_reason: issueState };

// 저장된 이슈 상태와 리스트가 어긋났을 때 어느 쪽을 따를지는 반영 대기(pending) 하나로 정한다
const decideStateAction = ({ desiredState, githubIssue }) => {
  if (desiredState === null || desiredState === githubIssue.state) {
    return githubIssue.pending ? 'clearPending' : 'none';
  }

  return githubIssue.pending ? 'movePlanka' : 'patchGithub';
};

// id 는 bigint 문자열이라 길이 → 사전순으로 비교한다
const compareLists = (a, b) =>
  a.position - b.position ||
  String(a.id).length - String(b.id).length ||
  String(a.id).localeCompare(String(b.id));

// 서브컬럼은 swimLaneId 없이 만들어지므로 부모 리스트의 레인을 따른다
const getScope = (list, listById) => {
  const owner = list.parentListId ? listById[list.parentListId] : list;
  return (owner && owner.swimLaneId) || null;
};

const pickTargetList = ({ lists, currentList, issueState, lastOpenListId }) => {
  const listById = Object.fromEntries(lists.map((list) => [list.id, list]));
  const scope = getScope(currentList, listById);
  const inScope = lists.filter((list) => getScope(list, listById) === scope);
  const topLevel = inScope.filter((list) => !list.parentListId).sort(compareLists);
  const findFirst = (type) => topLevel.find((list) => list.type === type) || null;

  // 카드는 서브컬럼에만 놓이므로 서브컬럼이 있으면 Active 로 바꾼다.
  // 다시 열렸다는 건 할 일이 남았다는 뜻이라 Done 서브컬럼도 Active 로 바꾼다.
  const toActive = (list) => {
    const parentId = list.parentListId || list.id;
    const active = inScope.find(
      (item) => item.parentListId === parentId && item.subColumnType === 'active',
    );

    if (list.parentListId) {
      return list.subColumnType === 'done' ? active || null : list;
    }

    return active || list;
  };

  if (issueState === IssueStates.COMPLETED) {
    return findFirst(ListTypes.CLOSED);
  }

  if (issueState === IssueStates.NOT_PLANNED) {
    return findFirst(ListTypes.DISCARD);
  }

  const lastOpenList = inScope.find(
    (list) => list.id === lastOpenListId && OPEN_LIST_TYPES.includes(list.type),
  );
  const fromLast = lastOpenList ? toActive(lastOpenList) : null;

  if (fromLast) {
    return fromLast;
  }

  const fallback = findFirst(ListTypes.TASK) || findFirst(ListTypes.BACKLOG);
  return fallback ? toActive(fallback) : null;
};

// UTF-16 단위로 자르되 서로게이트 쌍이 반으로 잘리지 않게 한다
const truncate = (text, maxLength) => {
  if (text.length <= maxLength) {
    return text;
  }

  const sliced = text.slice(0, maxLength);
  return /[\uD800-\uDBFF]$/.test(sliced) ? sliced.slice(0, -1) : sliced;
};

const buildIssueTitle = (name) => truncate(name, MAX_ISSUE_TITLE_LENGTH);

// 누구나 이슈 본문에 표식을 쓸 수 있으므로 서버 키로 서명해 우리가 만든 이슈만 알아본다
const signCardMarker = (cardId, secret) =>
  crypto
    .createHmac('sha256', secret)
    .update(`planka-card:${cardId}`)
    .digest('hex')
    .slice(0, MARKER_SIGNATURE_LENGTH);

const buildIssueBody = ({ cardId, description, cardUrl, secret }) => {
  // 숨은 표식은 이슈를 만든 직후 번호 저장에 실패했을 때 연결을 복구하는 데 쓴다
  const marker = `<!-- planka-card:${cardId}:${signCardMarker(cardId, secret)} -->`;
  const footer = `Planka 카드: ${cardUrl}\n${marker}`;

  if (!description) {
    return footer;
  }

  const room = MAX_ISSUE_BODY_LENGTH - BODY_SEPARATOR.length - footer.length;
  const text =
    description.length <= room
      ? description
      : `${truncate(description, room - TRUNCATION_NOTICE.length)}${TRUNCATION_NOTICE}`;

  return `${text}${BODY_SEPARATOR}${footer}`;
};

// 맨 뒤(우리가 붙인 것) 표식만 보고, 서명이 맞을 때만 카드 id 를 돌려준다
const extractCardIdFromBody = (body, secret) => {
  if (typeof body !== 'string') {
    return null;
  }

  const matches = [...body.matchAll(CARD_MARKER_REGEX)];

  if (matches.length === 0) {
    return null;
  }

  const [, cardId, signature] = matches[matches.length - 1];
  const isSigned = crypto.timingSafeEqual(
    Buffer.from(signature),
    Buffer.from(signCardMarker(cardId, secret)),
  );

  return isSigned ? cardId : null;
};

const buildContentHash = ({ name, description }) =>
  crypto
    .createHash('sha256')
    .update(JSON.stringify([name, description || '']))
    .digest('hex');

const getTopPosition = (positions) =>
  positions.length > 0
    ? positions.reduce((min, position) => Math.min(min, position), Infinity) / 2
    : POSITION_GAP;

// 우리가 이미 본(또는 만든) 변경보다 오래된 조회 결과는 무시한다.
// updated_at 은 초 단위라 같은 초면 상태로 가린다(만든 그 초에 자동화가 닫는 경우).
const isStaleIssue = (remoteIssue, githubIssue) => {
  if (!githubIssue || !githubIssue.updatedAt) {
    return false;
  }

  const remoteTime = new Date(remoteIssue.updated_at).getTime();
  const storedTime = new Date(githubIssue.updatedAt).getTime();

  return (
    remoteTime < storedTime ||
    (remoteTime === storedTime && normalizeIssueState(remoteIssue) === githubIssue.state)
  );
};

module.exports = {
  IssueStates,
  SINCE_OVERLAP_MS,
  MAX_ISSUE_TITLE_LENGTH,
  MAX_ISSUE_BODY_LENGTH,
  isValidRepository,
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
};
