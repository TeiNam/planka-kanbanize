/**
 * 카드 생성·수정 헬퍼가 GitHub 동기화를 요청하는지(훅 연결) 확인한다.
 * Postgres 테스트 DB 에서만 돈다(실행법은 github-sync-sync-card.test.js 머리말).
 */

const { expect } = require('chai');

const {
  createFakeGithub,
  createGithubUser,
  createFixture: createGithubFixture,
  createCard,
  skipUnlessPostgres,
} = require('../../fixtures/github-sync');

const PENDING_ISSUE = {
  repository: 'o/r',
  number: 1,
  state: 'completed',
  pending: true,
  contentHash: null,
  updatedAt: '2026-12-15T00:00:00Z',
};

describe('helpers/cards → github-sync 훅 연결', () => {
  let user;
  let calls;
  let savedHelper;

  before(skipUnlessPostgres);

  before(async () => {
    user = await createGithubUser();
  });

  beforeEach(() => {
    calls = [];
    savedHelper = sails.helpers.githubSync.scheduleCardSync;
    // 실제 동기화 대신 요청만 기록한다
    sails.helpers.githubSync.scheduleCardSync = {
      with: (inputs) => {
        calls.push(inputs);
      },
    };
  });

  afterEach(() => {
    sails.helpers.githubSync.scheduleCardSync = savedHelper;
  });

  const createFixture = () => createGithubFixture({ user });

  const updateCard = (fixture, card, list, values) =>
    sails.helpers.cards.updateOne.with({
      record: card,
      values,
      project: fixture.project,
      board: fixture.board,
      list,
      actorUser: user,
    });

  it('카드를 만들면 동기화를 요청한다', async () => {
    const fixture = await createFixture();

    const card = await sails.helpers.cards.createOne.with({
      project: fixture.project,
      values: {
        board: fixture.board,
        list: fixture.task,
        position: 65536,
        name: '새 카드',
        type: Card.Types.PROJECT,
        creatorUser: user,
      },
    });

    expect(calls).to.deep.equal([{ cardId: card.id }]);
  });

  it('리스트를 옮기면 동기화를 요청한다', async () => {
    const fixture = await createFixture();
    const card = await createCard(fixture, fixture.backlog);

    await updateCard(fixture, card, fixture.backlog, { list: fixture.task, position: 65536 });

    expect(calls).to.deep.equal([{ cardId: card.id }]);
  });

  it('이름만 바꿔도 동기화를 요청한다', async () => {
    const fixture = await createFixture();
    const card = await createCard(fixture, fixture.task);

    await updateCard(fixture, card, fixture.task, { name: '새 이름' });

    expect(calls).to.deep.equal([{ cardId: card.id }]);
  });

  it('반영 대기 중 사람이 옮기면 이동과 함께 반영 대기를 끈다(동기화가 돌기 전에 서버가 멈춰도 사람이 이긴다)', async () => {
    const fixture = await createFixture();
    const card = await createCard(fixture, fixture.backlog, { githubIssue: PENDING_ISSUE });

    await updateCard(fixture, card, fixture.backlog, { list: fixture.task, position: 65536 });

    expect((await Card.qm.getOneById(card.id)).githubIssue).to.deep.equal({
      ...PENDING_ISSUE,
      pending: false,
    });
  });

  it('동기화가 직접 옮길 때 넘긴 githubIssue 는 그대로 쓴다', async () => {
    const fixture = await createFixture();
    const card = await createCard(fixture, fixture.task, { githubIssue: PENDING_ISSUE });
    const githubIssue = { ...PENDING_ISSUE, state: 'open', pending: false, number: 2 };

    await updateCard(fixture, card, fixture.task, {
      list: fixture.backlog,
      position: 65536,
      githubIssue,
    });

    expect((await Card.qm.getOneById(card.id)).githubIssue).to.deep.equal(githubIssue);
  });
});

describe('helpers/github-sync/schedule-card-sync', () => {
  let user;
  let savedSyncCard;
  let syncedCardIds;
  let onSync;

  before(skipUnlessPostgres);

  before(async () => {
    user = await createGithubUser();
  });

  beforeEach(() => {
    syncedCardIds = [];
    onSync = () => {};
    savedSyncCard = sails.helpers.githubSync.syncCard;
    // GitHub 대신 어떤 카드가 동기화되는지만 기록한다
    sails.helpers.githubSync.syncCard = {
      with: async ({ cardId }) => {
        syncedCardIds.push(cardId);
        onSync(cardId);
      },
    };
  });

  afterEach(() => {
    sails.helpers.githubSync.syncCard = savedSyncCard;
  });

  it('백로그 생성 훅은 이슈를 열지 않고 태스크로 옮긴 훅이 같은 카드에 이슈를 연다', async () => {
    const fixture = await createGithubFixture({ user });
    const github = createFakeGithub();
    const nextSync = () =>
      new Promise((resolve, reject) => {
        sails.helpers.githubSync.syncCard = {
          with: (inputs) => savedSyncCard.with({ ...inputs, client: github }).then(resolve, reject),
        };
      });

    const backlogSync = nextSync();
    const card = await sails.helpers.cards.createOne.with({
      project: fixture.project,
      values: {
        board: fixture.board,
        list: fixture.backlog,
        position: 65536,
        name: '후보',
        type: Card.Types.PROJECT,
        creatorUser: user,
      },
    });
    expect((await backlogSync).githubIssue).to.equal(null);
    expect(github.writes()).to.be.empty;

    const taskSync = nextSync();
    await sails.helpers.cards.updateOne.with({
      record: card,
      values: { list: fixture.task, position: 65536 },
      project: fixture.project,
      board: fixture.board,
      list: fixture.backlog,
      actorUser: user,
    });

    expect(await taskSync).to.deep.include({
      id: card.id,
      listId: fixture.task.id,
    });
    expect((await Card.qm.getOneById(card.id)).githubIssue).to.include({
      number: 1,
      state: 'open',
    });
    expect(github.writes()).to.deep.equal(['createIssue']);
  });

  it('동기화를 멈춘 문제(저장소 바뀜 등)가 있는 보드의 카드는 즉시 동기화하지 않는다', async () => {
    const blocked = await createGithubFixture({ user, syncError: 'repositoryReplaced' });
    const active = await createGithubFixture({ user, syncError: 'linkedUserUnavailable' });
    const blockedCard = await createCard(blocked, blocked.task);
    const activeCard = await createCard(active, active.task);
    const activeSynced = new Promise((resolve) => {
      onSync = (cardId) => cardId === activeCard.id && resolve();
    });

    // 막힌 카드를 먼저 예약하고, 뒤에 예약한 카드가 동기화될 때까지 기다린다
    sails.helpers.githubSync.scheduleCardSync.with({ cardId: blockedCard.id });
    sails.helpers.githubSync.scheduleCardSync.with({ cardId: activeCard.id });
    await activeSynced;

    expect(syncedCardIds).to.deep.equal([activeCard.id]);
  });
});
