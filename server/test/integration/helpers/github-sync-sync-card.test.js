/**
 * helpers/github-sync/sync-card 통합 테스트.
 *
 * 카드 이동(cards.updateOne)이 트랜잭션을 쓰므로 sails-disk 에서는 건너뛴다.
 * Postgres 테스트 DB 로 실행하는 방법:
 *   DATABASE_URL=<test-db-url> node db/init.js
 *   sails_datastores__default__adapter=sails-postgresql sails_datastores__default__url=<test-db-url> \
 *     npx mocha --exit test/lifecycle.test.js test/integration/helpers/github-sync-*.test.js
 */

const { expect } = require('chai');

const { GithubApiError } = require('../../../utils/github-client');
const { buildContentHash } = require('../../../utils/github-sync');

const HOUR_MS = 60 * 60 * 1000;

// 이슈 상태를 메모리에 들고 있는 가짜 GitHub. updated_at 은 호출마다 1초씩 늘어난다.
const createFakeGithub = () => {
  const issues = new Map();
  let nextNumber = 1;
  let clock = Date.parse('2026-12-15T10:00:00Z');
  const tick = () => {
    clock += 1000;
    return new Date(clock).toISOString();
  };
  const snapshot = (number) => ({ number, ...issues.get(number) });

  const github = {
    calls: [],
    error: null,
    async createIssue(repository, { title, body }) {
      github.calls.push({ method: 'createIssue', repository, title, body });
      const number = nextNumber;
      nextNumber += 1;
      issues.set(number, { title, body, state: 'open', state_reason: null, updated_at: tick() });
      return snapshot(number);
    },
    async updateIssue(repository, number, fields) {
      github.calls.push({ method: 'updateIssue', repository, number, fields });

      if (github.error) {
        const { error } = github;
        github.error = null;
        throw error;
      }

      issues.set(number, { ...issues.get(number), ...fields, updated_at: tick() });
      return snapshot(number);
    },
    // GitHub 쪽에서 일어난 변경을 흉내 낸다
    remoteChange(number, fields) {
      issues.set(number, { ...issues.get(number), ...fields, updated_at: tick() });
      return snapshot(number);
    },
    past(number, fields) {
      return { ...snapshot(number), ...fields, updated_at: '2026-12-15T09:00:00.000Z' };
    },
    methods: () => github.calls.map(({ method }) => method),
  };

  return github;
};

describe('helpers/github-sync/sync-card', () => {
  let user;
  let github;
  let seq = 0;

  before(function beforeCallback() {
    if (sails.config.datastores.default.adapter !== 'sails-postgresql') {
      this.skip();
    }
  });

  before(async () => {
    user = await User.create({
      email: `github-sync-card-${Date.now()}@test.com`,
      name: 'GitHub Sync User',
      role: User.Roles.ADMIN,
    }).fetch();
  });

  beforeEach(() => {
    github = createFakeGithub();
  });

  const createFixture = async ({ withDiscard = true, linkedAt = Date.now() - HOUR_MS } = {}) => {
    seq += 1;
    const project = await Project.create({ name: `GitHub Sync ${seq}` }).fetch();
    const board = await Board.create({
      projectId: project.id,
      position: 65536,
      name: `GitHub Sync Board ${seq}`,
      githubRepository: 'o/r',
      githubLinkedAt: new Date(linkedAt).toISOString(),
      githubLinkedByUserId: user.id,
    }).fetch();

    const createList = (type, position, name) =>
      List.qm.createOne({ boardId: board.id, type, position, name });

    const backlog = await createList(List.Types.BACKLOG, 65536, 'Backlog');
    const task = await createList(List.Types.TASK, 131072, 'Doing');
    const closed = await createList(List.Types.CLOSED, 196608, 'Done');
    const discard = withDiscard ? await createList(List.Types.DISCARD, 262144, 'Discard') : null;
    const lists = await List.qm.getByBoardId(board.id);

    return { project, board, lists, backlog, task, closed, discard };
  };

  const createCard = (fixture, list, values = {}) =>
    Card.create({
      boardId: fixture.board.id,
      listId: list.id,
      creatorUserId: user.id,
      type: Card.Types.PROJECT,
      position: 65536,
      name: '카드',
      ...values,
    }).fetch();

  const sync = (fixture, card, inputs = {}) =>
    sails.helpers.githubSync.syncCard.with({
      cardId: card.id,
      board: fixture.board,
      project: fixture.project,
      lists: fixture.lists,
      actorUser: user,
      client: github,
      ...inputs,
    });

  // 사람이 옮긴 것처럼 리스트만 바꾼다(블로커 검사 없이)
  const moveDirectly = async (card, list) => {
    const { card: moved } = await Card.qm.updateOne(card.id, { listId: list.id });
    return moved;
  };

  it('연결 이후 카드 → 이슈 생성, 표식 본문, githubIssue 저장', async () => {
    const fixture = await createFixture();
    const card = await createCard(fixture, fixture.task, { description: '설명' });

    const synced = await sync(fixture, card);

    expect(github.methods()).to.deep.equal(['createIssue']);
    expect(github.calls[0].body.endsWith(`<!-- planka-card:${card.id} -->`)).to.equal(true);
    expect(synced.githubIssue).to.include({
      repository: 'o/r',
      number: 1,
      state: 'open',
      pending: false,
      contentHash: buildContentHash({ name: '카드', description: '설명' }),
    });
    expect(synced.githubIssue.updatedAt).to.be.a('string');
  });

  it('연결 이전 카드 → 이슈를 만들지 않음', async () => {
    const fixture = await createFixture({ linkedAt: Date.now() + HOUR_MS });
    const card = await createCard(fixture, fixture.task);

    const synced = await sync(fixture, card);

    expect(github.calls).to.have.lengthOf(0);
    expect(synced.githubIssue).to.equal(null);
  });

  it('GitHub에서 completed → closed 리스트로 이동, GitHub로 다시 PATCH하지 않음', async () => {
    const fixture = await createFixture();
    const card = await sync(fixture, await createCard(fixture, fixture.task));
    const remoteIssue = github.remoteChange(1, { state: 'closed', state_reason: 'completed' });

    const synced = await sync(fixture, card, { remoteIssue });

    expect(synced.listId).to.equal(fixture.closed.id);
    expect(synced.githubIssue).to.include({ state: 'completed', pending: false });
    expect(github.methods()).to.deep.equal(['createIssue']);
  });

  it('다시 열림 → 마지막으로 있던 열린 리스트로 돌아온다', async () => {
    const fixture = await createFixture();
    const card = await sync(fixture, await createCard(fixture, fixture.backlog));
    const closedIssue = github.remoteChange(1, { state: 'closed', state_reason: 'completed' });
    const closedCard = await sync(fixture, card, { remoteIssue: closedIssue });
    const reopenedIssue = github.remoteChange(1, { state: 'open', state_reason: 'reopened' });

    const synced = await sync(fixture, closedCard, { remoteIssue: reopenedIssue });

    expect(synced.listId).to.equal(fixture.backlog.id);
    expect(synced.githubIssue).to.include({ state: 'open', pending: false });
  });

  it('블로커 때문에 이동 실패 → pending, PATCH 없음, 블로커 해제 후 재시도로 이동', async () => {
    const fixture = await createFixture();
    const card = await sync(fixture, await createCard(fixture, fixture.task));
    await Blocker.create({ cardId: card.id, reason: '대기' });
    const remoteIssue = github.remoteChange(1, { state: 'closed', state_reason: 'completed' });

    const blocked = await sync(fixture, card, { remoteIssue });

    expect(blocked.listId).to.equal(fixture.task.id);
    expect(blocked.githubIssue).to.include({ state: 'completed', pending: true });
    expect(github.methods()).to.deep.equal(['createIssue']);

    await Blocker.update({ cardId: card.id }).set({ status: Blocker.Statuses.RESOLVED });
    const retried = await sync(fixture, blocked);

    expect(retried.listId).to.equal(fixture.closed.id);
    expect(retried.githubIssue.pending).to.equal(false);
    expect(github.methods()).to.deep.equal(['createIssue']);
  });

  it('대상 리스트가 없음(discard 없는 보드에서 not_planned) → pending, PATCH 없음', async () => {
    const fixture = await createFixture({ withDiscard: false });
    const card = await sync(fixture, await createCard(fixture, fixture.task));
    const remoteIssue = github.remoteChange(1, { state: 'closed', state_reason: 'not_planned' });

    const synced = await sync(fixture, card, { remoteIssue });

    expect(synced.listId).to.equal(fixture.task.id);
    expect(synced.githubIssue).to.include({ state: 'not_planned', pending: true });
    expect(github.methods()).to.deep.equal(['createIssue']);
  });

  it('사람이 discard로 옮김(pending 없음) → 이슈를 not_planned로 닫는다', async () => {
    const fixture = await createFixture();
    const card = await sync(fixture, await createCard(fixture, fixture.task));
    await moveDirectly(card, fixture.discard);

    const synced = await sync(fixture, card, { isListChanged: true });

    expect(github.calls[1]).to.deep.include({
      method: 'updateIssue',
      number: 1,
      fields: { state: 'closed', state_reason: 'not_planned' },
    });
    expect(synced.githubIssue).to.include({ state: 'not_planned', pending: false });
  });

  it('pending 중 사람이 옮기면(isListChanged) Planka가 이긴다 → PATCH', async () => {
    const fixture = await createFixture();
    const card = await sync(fixture, await createCard(fixture, fixture.task));
    await Blocker.create({ cardId: card.id, reason: '대기' });
    const remoteIssue = github.remoteChange(1, { state: 'closed', state_reason: 'completed' });
    const pendingCard = await sync(fixture, card, { remoteIssue });
    await moveDirectly(pendingCard, fixture.backlog);

    const synced = await sync(fixture, pendingCard, { isListChanged: true });

    expect(github.calls[1]).to.deep.include({ method: 'updateIssue', fields: { state: 'open' } });
    expect(synced.listId).to.equal(fixture.backlog.id);
    expect(synced.githubIssue).to.include({ state: 'open', pending: false });
  });

  it('오래된 remoteIssue(updated_at <= 저장값) → 무시', async () => {
    const fixture = await createFixture();
    const card = await sync(fixture, await createCard(fixture, fixture.task));
    const staleIssue = github.past(1, { state: 'closed', state_reason: 'completed' });

    const synced = await sync(fixture, card, { remoteIssue: staleIssue });

    expect(synced.listId).to.equal(fixture.task.id);
    expect(synced.githubIssue).to.include({ state: 'open', pending: false });
  });

  it('카드 이름 변경 → title·body PATCH, 같은 내용이면 PATCH 없음', async () => {
    const fixture = await createFixture();
    const card = await sync(fixture, await createCard(fixture, fixture.task));

    await sync(fixture, card);
    expect(github.methods()).to.deep.equal(['createIssue']);

    await Card.qm.updateOne(card.id, { name: '새 이름' });
    const synced = await sync(fixture, card);

    expect(github.calls[1].method).to.equal('updateIssue');
    expect(github.calls[1].fields.title).to.equal('새 이름');
    expect(github.calls[1].fields.body).to.include(`<!-- planka-card:${card.id} -->`);
    expect(synced.githubIssue.contentHash).to.equal(
      buildContentHash({ name: '새 이름', description: null }),
    );
  });

  it('제목 PATCH 응답에서 GitHub가 닫힌 걸 알면 pending을 켠다', async () => {
    const fixture = await createFixture();
    const card = await sync(fixture, await createCard(fixture, fixture.task));
    github.remoteChange(1, { state: 'closed', state_reason: 'completed' });
    await Card.qm.updateOne(card.id, { name: '새 이름' });
    await Blocker.create({ cardId: card.id, reason: '대기' });

    const synced = await sync(fixture, card);

    expect(synced.githubIssue).to.include({ state: 'completed', pending: true });
    expect(github.methods()).to.deep.equal(['createIssue', 'updateIssue']);
  });

  it('githubIssue 없는 카드 + 표식 이슈 → 연결 복구, 새 이슈를 만들지 않음', async () => {
    const fixture = await createFixture();
    const card = await createCard(fixture, fixture.task);
    const remoteIssue = await github.createIssue('o/r', {
      title: '카드',
      body: `Planka 카드: x\n<!-- planka-card:${card.id} -->`,
    });
    github.calls.length = 0;

    const synced = await sync(fixture, card, { remoteIssue });

    expect(github.methods()).to.not.include('createIssue');
    expect(synced.githubIssue).to.include({ repository: 'o/r', number: 1, state: 'open' });
    expect(synced.githubIssue.pending).to.equal(false);
  });

  it('404는 로그만 남기고 넘어가고, rate limit은 다시 던진다', async () => {
    const fixture = await createFixture();
    const card = await sync(fixture, await createCard(fixture, fixture.task));
    await moveDirectly(card, fixture.discard);

    github.error = new GithubApiError({
      method: 'PATCH',
      path: '/repos/o/r/issues/1',
      status: 404,
      isRateLimited: false,
    });
    const afterNotFound = await sync(fixture, card);
    expect(afterNotFound.githubIssue.state).to.equal('open');

    github.error = new GithubApiError({
      method: 'PATCH',
      path: '/repos/o/r/issues/1',
      status: 403,
      isRateLimited: true,
    });
    const error = await sync(fixture, card).catch((e) => e);
    expect(error.isRateLimited).to.equal(true);
  });
});
