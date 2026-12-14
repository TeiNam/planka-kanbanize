const crypto = require('crypto');
const { expect } = require('chai');

const { Types: ListTypes } = require('../../api/models/List');
const { GithubSyncErrors } = require('../../api/models/Board');
const {
  SINCE_OVERLAP_MS,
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
  isCreatedAfterLink,
  pickOriginalIssue,
  isSameRepository,
  needsSync,
  getRepositorySyncError,
  isBlockingSyncError,
} = require('../../utils/github-sync');

// 보드 공통(레인 null): BL(backlog) · A(task, 서브컬럼 A1 active / A2 done) · B(task) · C(closed) · D(discard)
// expedite 레인 'L': E(task, 서브컬럼 E1 active) · F(closed) — discard 없음
const list = (id, type, position, extra = {}) => ({
  id,
  type,
  position,
  swimLaneId: null,
  parentListId: null,
  subColumnType: null,
  ...extra,
});

const BL = list('BL', ListTypes.BACKLOG, 1);
const A = list('A', ListTypes.TASK, 2);
const A1 = list('A1', ListTypes.TASK, 65536, { parentListId: 'A', subColumnType: 'active' });
const A2 = list('A2', ListTypes.TASK, 131072, { parentListId: 'A', subColumnType: 'done' });
const B = list('B', ListTypes.TASK, 3);
const C = list('C', ListTypes.CLOSED, 4);
const D = list('D', ListTypes.DISCARD, 5);
const AR = list('AR', ListTypes.ARCHIVE, null);
const TR = list('TR', ListTypes.TRASH, null);
const E = list('E', ListTypes.TASK, 1, { swimLaneId: 'L' });
const E1 = list('E1', ListTypes.TASK, 65536, { parentListId: 'E', subColumnType: 'active' });
const F = list('F', ListTypes.CLOSED, 2, { swimLaneId: 'L' });

// 일부러 position 순서와 다르게 섞어 둔다
const LISTS = [D, C, B, A2, A1, A, BL, AR, TR, F, E1, E];

const pickFrom = (lists, issueState, currentList, lastOpenListId = null) =>
  pickTargetList({ lists, currentList, issueState, lastOpenListId });
const pick = (...args) => pickFrom(LISTS, ...args);

describe('github-sync', () => {
  it('isValidRepository: 형식·길이·점 이름', () => {
    expect(isValidRepository('TeiNam/planka-kanbanize')).to.equal(true);
    expect(isValidRepository('a/b.c_d-e')).to.equal(true);
    ['', 'noslash', 'a/b/c', 'a b/c', `${'x'.repeat(40)}/r`, 'o/..', 'o/.', null, 1].forEach(
      (value) => expect(isValidRepository(value), String(value)).to.equal(false),
    );
  });

  it('getDesiredIssueState: 리스트 종류 매핑', () => {
    expect(getDesiredIssueState(ListTypes.BACKLOG)).to.equal('open');
    expect(getDesiredIssueState(ListTypes.TASK)).to.equal('open');
    expect(getDesiredIssueState(ListTypes.CLOSED)).to.equal('completed');
    expect(getDesiredIssueState(ListTypes.DISCARD)).to.equal('not_planned');
    expect(getDesiredIssueState(ListTypes.TRASH)).to.equal('not_planned');
    expect(getDesiredIssueState(ListTypes.ARCHIVE)).to.equal(null);
  });

  it('normalizeIssueState: duplicate·null 처리', () => {
    expect(normalizeIssueState({ state: 'open', state_reason: 'reopened' })).to.equal('open');
    expect(normalizeIssueState({ state: 'closed', state_reason: 'completed' })).to.equal(
      'completed',
    );
    expect(normalizeIssueState({ state: 'closed', state_reason: null })).to.equal('completed');
    expect(normalizeIssueState({ state: 'closed', state_reason: 'not_planned' })).to.equal(
      'not_planned',
    );
    expect(normalizeIssueState({ state: 'closed', state_reason: 'duplicate' })).to.equal(
      'not_planned',
    );
  });

  it('toIssueStatePatch', () => {
    expect(toIssueStatePatch('open')).to.deep.equal({ state: 'open' });
    expect(toIssueStatePatch('completed')).to.deep.equal({
      state: 'closed',
      state_reason: 'completed',
    });
    expect(toIssueStatePatch('not_planned')).to.deep.equal({
      state: 'closed',
      state_reason: 'not_planned',
    });
  });

  it('decideStateAction: 설계 4장 판단표', () => {
    const gi = (state, pending) => ({ state, pending });
    expect(decideStateAction({ desiredState: null, githubIssue: gi('open', true) })).to.equal(
      'clearPending',
    );
    expect(decideStateAction({ desiredState: null, githubIssue: gi('open', false) })).to.equal(
      'none',
    );
    expect(decideStateAction({ desiredState: 'open', githubIssue: gi('open', false) })).to.equal(
      'none',
    );
    expect(decideStateAction({ desiredState: 'open', githubIssue: gi('open', true) })).to.equal(
      'clearPending',
    );
    expect(
      decideStateAction({ desiredState: 'open', githubIssue: gi('completed', true) }),
    ).to.equal('movePlanka');
    expect(
      decideStateAction({ desiredState: 'open', githubIssue: gi('completed', false) }),
    ).to.equal('patchGithub');
  });

  describe('pickTargetList', () => {
    it('completed → 같은 범위의 첫 closed', () => expect(pick('completed', B).id).to.equal('C'));
    it('not_planned → 같은 범위의 첫 discard', () =>
      expect(pick('not_planned', B).id).to.equal('D'));
    it('expedite 레인 카드는 그 레인 리스트만', () =>
      expect(pick('completed', E).id).to.equal('F'));
    it('레인에 discard가 없으면 null', () => expect(pick('not_planned', E)).to.equal(null));
    it('open → 마지막 열린 리스트', () => expect(pick('open', C, 'B').id).to.equal('B'));
    it('open → 마지막이 Done 서브컬럼이면 형제 Active', () =>
      expect(pick('open', C, 'A2').id).to.equal('A1'));
    it('open → 마지막이 서브컬럼을 가진 부모면 그 Active', () =>
      expect(pick('open', C, 'A').id).to.equal('A1'));
    it('open → 마지막 리스트가 없으면 첫 task, 서브컬럼 있으면 Active', () =>
      expect(pick('open', C, null).id).to.equal('A1'));
    it('open → 마지막 리스트가 다른 범위면 대체 규칙', () =>
      expect(pick('open', C, 'E').id).to.equal('A1'));
    it('open → 마지막 리스트가 닫힌 종류면 대체 규칙', () =>
      expect(pick('open', C, 'D').id).to.equal('A1'));
    it('open → task가 없으면 첫 backlog', () => {
      const withoutTasks = LISTS.filter((l) => l.type !== ListTypes.TASK);
      expect(pickFrom(withoutTasks, 'open', C, null).id).to.equal('BL');
    });
    it('서브컬럼의 범위는 부모 레인을 따른다', () =>
      expect(pick('completed', E1).id).to.equal('F'));
  });

  it('buildIssueTitle: 256자로 자른다', () => {
    expect(buildIssueTitle('x'.repeat(300))).to.have.lengthOf(256);
    expect(buildIssueTitle('짧은 제목')).to.equal('짧은 제목');
  });

  // 표식 서명: HMAC-SHA256(secret, 'planka-card:<id>') 앞 16자
  const SECRET = 's3cret';
  const sign = (cardId, secret = SECRET) =>
    crypto.createHmac('sha256', secret).update(`planka-card:${cardId}`).digest('hex').slice(0, 16);
  const marker = (cardId, secret = SECRET) =>
    `<!-- planka-card:${cardId}:${sign(cardId, secret)} -->`;

  it('buildIssueBody: 설명 + 링크 + 서명한 표식, 한도 안으로 자른다', () => {
    const body = buildIssueBody({
      cardId: '42',
      description: '설명',
      cardUrl: 'https://p/cards/42',
      secret: SECRET,
    });
    expect(body).to.equal(`설명\n\n---\nPlanka 카드: https://p/cards/42\n${marker('42')}`);
    expect(
      buildIssueBody({ cardId: '42', description: null, cardUrl: 'u', secret: SECRET }),
    ).to.equal(`Planka 카드: u\n${marker('42')}`);
    const long = buildIssueBody({
      cardId: '42',
      description: 'y'.repeat(70000),
      cardUrl: 'u',
      secret: SECRET,
    });
    expect(long.length).to.be.at.most(MAX_ISSUE_BODY_LENGTH);
    expect(long.endsWith(marker('42'))).to.equal(true);
  });

  it('extractCardIdFromBody: 마지막 표식만, 서명이 맞을 때만 믿는다', () => {
    expect(extractCardIdFromBody(`a ${marker('1')} b\n${marker('42')}`, SECRET)).to.equal('42');
    // 서명 없는 표식, 다른 키로 서명한 표식, 마지막이 위조면 거부
    expect(extractCardIdFromBody('<!-- planka-card:42 -->', SECRET)).to.equal(null);
    expect(extractCardIdFromBody(marker('42', 'other'), SECRET)).to.equal(null);
    expect(
      extractCardIdFromBody(`${marker('42')}\n<!-- planka-card:7:0000000000000000 -->`, SECRET),
    ).to.equal(null);
    expect(extractCardIdFromBody('표식 없음', SECRET)).to.equal(null);
    expect(extractCardIdFromBody(null, SECRET)).to.equal(null);
  });

  it('buildContentHash: 내용이 같으면 같고 다르면 다르다', () => {
    expect(buildContentHash({ name: 'a', description: null })).to.equal(
      buildContentHash({ name: 'a', description: '' }),
    );
    expect(buildContentHash({ name: 'a', description: 'b' })).to.not.equal(
      buildContentHash({ name: 'ab', description: '' }),
    );
  });

  it('getTopPosition', () => {
    expect(getTopPosition([])).to.equal(65536);
    expect(getTopPosition([131072, 65536])).to.equal(32768);
  });

  it('isStaleIssue', () => {
    expect(
      isStaleIssue(
        { updated_at: '2026-12-15T10:00:00Z', state: 'open' },
        { updatedAt: '2026-12-15T10:00:00Z', state: 'open' },
      ),
    ).to.equal(true);
    expect(
      isStaleIssue({ updated_at: '2026-12-15T10:00:01Z' }, { updatedAt: '2026-12-15T10:00:00Z' }),
    ).to.equal(false);
    expect(isStaleIssue({ updated_at: '2026-12-15T10:00:00Z' }, null)).to.equal(false);
  });

  it('isStaleIssue: 같은 초라도 상태가 다르면 새 변경으로 본다', () => {
    // 이슈를 만든 그 초에 GitHub 자동화가 닫으면 updated_at 이 같다
    expect(
      isStaleIssue(
        { updated_at: '2026-12-15T10:00:00Z', state: 'closed', state_reason: 'completed' },
        { updatedAt: '2026-12-15T10:00:00Z', state: 'open' },
      ),
    ).to.equal(false);
  });

  describe('pickOriginalIssue', () => {
    const CARD_CREATED_AT = '2026-12-15T10:00:00.000Z';
    const issue = (number, createdAt) => ({ number, created_at: createdAt });

    it('표식이 복사돼도 가장 먼저 만든(번호가 작은) 이슈를 고른다', () => {
      const original = issue(5, '2026-12-15T10:00:01Z');
      const copy = issue(9, '2026-12-15T10:30:00Z');

      expect(pickOriginalIssue([copy, original], CARD_CREATED_AT)).to.equal(original);
    });

    it('카드보다 먼저 있던 이슈는 표식을 붙여도 고르지 않는다(시계 차이 여유는 둔다)', () => {
      const beforeCard = issue(2, '2026-12-14T00:00:00Z');
      const withinSkew = issue(3, new Date(Date.parse(CARD_CREATED_AT) - 1000).toISOString());

      expect(pickOriginalIssue([beforeCard], CARD_CREATED_AT)).to.equal(null);
      expect(pickOriginalIssue([beforeCard, withinSkew], CARD_CREATED_AT)).to.equal(withinSkew);
      expect(
        pickOriginalIssue(
          [issue(4, new Date(Date.parse(CARD_CREATED_AT) - SINCE_OVERLAP_MS - 1000).toISOString())],
          CARD_CREATED_AT,
        ),
      ).to.equal(null);
    });

    it('후보가 없으면 null', () => {
      expect(pickOriginalIssue([], CARD_CREATED_AT)).to.equal(null);
    });
  });

  it('isCreatedAfterLink: 연결 시각 이후(같은 시각 포함) 만든 카드만', () => {
    const board = { githubLinkedAt: '2026-12-15T10:00:00.000Z' };

    expect(isCreatedAfterLink({ createdAt: '2026-12-15T10:00:00.000Z' }, board)).to.equal(true);
    expect(isCreatedAfterLink({ createdAt: '2026-12-15T09:59:59.999Z' }, board)).to.equal(false);
    expect(
      isCreatedAfterLink({ createdAt: '2026-12-15T10:00:00.000Z' }, { githubLinkedAt: null }),
    ).to.equal(false);
  });

  describe('isSameRepository', () => {
    const issue = (values) => ({ repository: 'o/r', number: 1, ...values });
    const board = (values) => ({ githubRepository: 'o/r', githubRepositoryId: '1', ...values });

    it('둘 다 저장소 id 를 알면 id 로 본다(이름을 바꿔도 같은 저장소, 이름을 다시 써도 다른 저장소)', () => {
      expect(
        isSameRepository(issue({ repositoryId: '1' }), board({ githubRepository: 'o/renamed' })),
      ).to.equal(true);
      expect(
        isSameRepository(issue({ repositoryId: '1' }), board({ githubRepositoryId: '2' })),
      ).to.equal(false);
    });

    it('한쪽이라도 id 를 모르면(이전 버전에서 저장) 이름으로 본다', () => {
      expect(isSameRepository(issue(), board())).to.equal(true);
      expect(
        isSameRepository(issue({ repositoryId: '1' }), board({ githubRepositoryId: null })),
      ).to.equal(true);
      expect(isSameRepository(issue(), board({ githubRepository: 'o/other' }))).to.equal(false);
    });
  });

  describe('needsSync', () => {
    const board = { githubRepository: 'o/r', githubLinkedAt: '2026-12-15T10:00:00.000Z' };
    const taskList = { id: 'l1', type: ListTypes.TASK };
    const closedList = { id: 'l2', type: ListTypes.CLOSED };
    const archiveList = { id: 'l3', type: ListTypes.ARCHIVE };
    const card = (githubIssue, values = {}) => ({
      name: '카드',
      description: null,
      createdAt: '2026-12-15T11:00:00.000Z',
      githubIssue,
      ...values,
    });
    const syncedIssue = (values = {}) => ({
      repository: 'o/r',
      number: 1,
      state: 'open',
      pending: false,
      contentHash: buildContentHash({ name: '카드', description: null }),
      ...values,
    });

    it('이슈와 리스트·내용이 맞는 카드는 건너뛴다', () => {
      expect(needsSync({ card: card(syncedIssue()), list: taskList, board })).to.equal(false);
    });

    it('저장소 이름이 바뀌었으면(id 같음) 링크의 이름을 고치도록 맞춘다', () => {
      const renamedBoard = { ...board, githubRepository: 'o/renamed', githubRepositoryId: '1' };

      expect(
        needsSync({
          card: card(syncedIssue({ repositoryId: '1' })),
          list: taskList,
          board: renamedBoard,
        }),
      ).to.equal(true);
    });

    it('받아온 이슈가 저장된 것보다 새롭고 상태가 다르면 맞춘다', () => {
      const githubIssue = syncedIssue({ updatedAt: '2026-12-15T11:00:00Z' });
      const closed = { state: 'closed', state_reason: 'completed' };

      expect(
        needsSync({
          card: card(githubIssue),
          list: taskList,
          board,
          remoteIssue: { ...closed, updated_at: '2026-12-15T11:05:00Z' },
        }),
      ).to.equal(true);
      // 상태가 같으면(우리 변경이 되돌아온 것) 할 일이 없다
      expect(
        needsSync({
          card: card(githubIssue),
          list: taskList,
          board,
          remoteIssue: { state: 'open', updated_at: '2026-12-15T11:05:00Z' },
        }),
      ).to.equal(false);
      // 저장된 것보다 오래된 조회 결과는 무시한다
      expect(
        needsSync({
          card: card(githubIssue),
          list: taskList,
          board,
          remoteIssue: { ...closed, updated_at: '2026-12-15T10:55:00Z' },
        }),
      ).to.equal(false);
    });

    it('이슈 없는 카드는 표식 이슈가 와도 연결 이후 카드만 맞춘다', () => {
      expect(
        needsSync({
          card: card(null, { createdAt: '2026-12-15T09:00:00.000Z' }),
          list: taskList,
          board,
          remoteIssue: { state: 'open' },
        }),
      ).to.equal(false);
    });

    it('이슈 없는 카드는 연결 이후에 만든 것만 맞춘다', () => {
      expect(needsSync({ card: card(null), list: taskList, board })).to.equal(true);
      expect(
        needsSync({
          card: card(null, { createdAt: '2026-12-15T09:00:00.000Z' }),
          list: taskList,
          board,
        }),
      ).to.equal(false);
    });

    it('다른 저장소 이슈는 건너뛴다', () => {
      expect(
        needsSync({
          card: card(syncedIssue({ repository: 'o/other', pending: true })),
          list: taskList,
          board,
        }),
      ).to.equal(false);
    });

    it('이름이 같아도 저장소 id 가 다르면(이름 재사용 뒤 다시 연결) 다른 저장소다', () => {
      const relinked = { ...board, githubRepositoryId: '2' };

      expect(
        needsSync({
          card: card(syncedIssue({ repositoryId: '1', pending: true })),
          list: taskList,
          board: relinked,
        }),
      ).to.equal(false);
      // id 를 모르는 쪽이 있으면(이전 버전 카드·보드) 이름으로만 본다
      expect(
        needsSync({ card: card(syncedIssue({ pending: true })), list: taskList, board: relinked }),
      ).to.equal(true);
    });

    it('반영 대기·내용 변경·리스트와 다른 상태면 맞춘다', () => {
      expect(
        needsSync({ card: card(syncedIssue({ pending: true })), list: taskList, board }),
      ).to.equal(true);
      expect(
        needsSync({ card: card(syncedIssue(), { name: '새 이름' }), list: taskList, board }),
      ).to.equal(true);
      expect(needsSync({ card: card(syncedIssue()), list: closedList, board })).to.equal(true);
    });

    it('archive 는 상태를 맞추지 않는다', () => {
      expect(
        needsSync({ card: card(syncedIssue({ state: 'completed' })), list: archiveList, board }),
      ).to.equal(false);
    });
  });

  describe('getRepositorySyncError', () => {
    const board = { githubRepositoryId: '42', githubPublicConfirmed: false };
    const repository = (values = {}) => ({
      id: 42,
      private: true,
      archived: false,
      has_issues: true,
      ...values,
    });

    it('그대로면 null, 저장된 id 가 없으면 비교하지 않는다', () => {
      expect(getRepositorySyncError(repository(), board)).to.equal(null);
      expect(
        getRepositorySyncError(repository({ id: 7 }), { ...board, githubRepositoryId: null }),
      ).to.equal(null);
    });

    it('이름이 같아도 다른 저장소면 repositoryReplaced', () => {
      expect(getRepositorySyncError(repository({ id: 7 }), board)).to.equal(
        GithubSyncErrors.REPOSITORY_REPLACED,
      );
    });

    it('archive·이슈 꺼짐', () => {
      expect(getRepositorySyncError(repository({ archived: true }), board)).to.equal(
        GithubSyncErrors.REPOSITORY_ARCHIVED,
      );
      expect(getRepositorySyncError(repository({ has_issues: false }), board)).to.equal(
        GithubSyncErrors.ISSUES_DISABLED,
      );
    });

    it('연결 뒤 공개로 바뀌었고 공개 동의가 없으면 멈춘다', () => {
      expect(getRepositorySyncError(repository({ private: false }), board)).to.equal(
        GithubSyncErrors.PUBLIC_REPOSITORY_NOT_CONFIRMED,
      );
      expect(
        getRepositorySyncError(repository({ private: false }), {
          ...board,
          githubPublicConfirmed: true,
        }),
      ).to.equal(null);
    });
  });

  it('isBlockingSyncError: 연결한 사용자 문제만 막지 않는다', () => {
    expect(isBlockingSyncError(null)).to.equal(false);
    expect(isBlockingSyncError(GithubSyncErrors.LINKED_USER_UNAVAILABLE)).to.equal(false);
    expect(isBlockingSyncError(GithubSyncErrors.UNAUTHORIZED)).to.equal(true);
    expect(isBlockingSyncError(GithubSyncErrors.REPOSITORY_REPLACED)).to.equal(true);
  });
});
