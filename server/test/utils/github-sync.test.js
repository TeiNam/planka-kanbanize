const crypto = require('crypto');
const { expect } = require('chai');

const { Types: ListTypes } = require('../../api/models/List');
const {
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
});
