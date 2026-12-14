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
const {
  buildContentHash,
  buildIssueBody,
  extractCardIdFromBody,
} = require('../../../utils/github-sync');
const {
  HOUR_MS,
  createFakeGithub,
  createGithubUser,
  createFixture: createGithubFixture,
  createCard,
  skipUnlessPostgres,
} = require('../../fixtures/github-sync');

describe('helpers/github-sync/sync-card', () => {
  let user;
  let github;

  before(skipUnlessPostgres);

  before(async () => {
    user = await createGithubUser();
  });

  beforeEach(() => {
    github = createFakeGithub();
  });

  const createFixture = (options) => createGithubFixture({ user, ...options });

  // 서버가 이슈 본문 표식에 서명할 때 쓰는 키
  const secret = () => sails.config.session.secret;
  const signedBody = (cardId) =>
    buildIssueBody({ cardId, description: null, cardUrl: 'x', secret: secret() });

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

  // 사람이 화면에서 옮기는 경로(cards.updateOne): 이동과 함께 반영 대기를 끄고 동기화를 요청한다
  const moveByHuman = (fixture, card, fromList, toList) =>
    sails.helpers.cards.updateOne.with({
      record: card,
      values: { list: toList, position: 65536 },
      project: fixture.project,
      board: fixture.board,
      list: fromList,
      actorUser: user,
    });

  it('연결 이후 카드 → 이슈 생성, 표식 본문, githubIssue 저장', async () => {
    const fixture = await createFixture();
    const card = await createCard(fixture, fixture.task, { description: '설명' });

    const synced = await sync(fixture, card);

    expect(github.writes()).to.deep.equal(['createIssue']);
    expect(extractCardIdFromBody(github.writeCalls()[0].body, secret())).to.equal(card.id);
    expect(synced.githubIssue).to.include({
      repository: 'o/r',
      number: 1,
      state: 'open',
      pending: false,
      contentHash: buildContentHash({ name: '카드', description: '설명' }),
    });
    expect(synced.githubIssue.updatedAt).to.be.a('string');
  });

  it('만들거나 복구한 이슈에 보드의 저장소 id 를 함께 저장한다', async () => {
    const fixture = await createFixture({ repositoryId: '7' });
    github.repository = { ...github.repository, id: 7 };
    const created = await sync(fixture, await createCard(fixture, fixture.task));
    const orphan = await createCard(fixture, fixture.task);
    const remoteIssue = await github.createIssue('o/r', {
      title: '카드',
      body: signedBody(orphan.id),
    });

    const recovered = await sync(fixture, orphan, { remoteIssue });

    expect(created.githubIssue.repositoryId).to.equal('7');
    expect(recovered.githubIssue.repositoryId).to.equal('7');
  });

  it('이름 재사용 뒤 같은 이름으로 다시 연결해도 옛 저장소 카드는 새 저장소 이슈를 건드리지 않는다', async () => {
    const fixture = await createFixture({ repositoryId: '1' });
    const card = await sync(fixture, await createCard(fixture, fixture.task));
    // 옛 저장소가 사라지고 같은 이름의 다른 저장소(id 2)로 다시 연결했다
    github.repository = { ...github.repository, id: 2 };
    const relinked = await Board.qm.updateOne(fixture.board.id, { githubRepositoryId: '2' });
    await Card.qm.updateOne(card.id, { name: '옛 저장소 카드의 새 이름' });
    const remoteIssue = github.remoteChange(1, { state: 'closed', state_reason: 'completed' });

    const synced = await sync({ ...fixture, board: relinked }, card, { remoteIssue });

    expect(github.writes()).to.deep.equal(['createIssue']);
    expect(synced.listId).to.equal(fixture.task.id);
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
    expect(github.writes()).to.deep.equal(['createIssue']);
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
    expect(github.writes()).to.deep.equal(['createIssue']);

    await Blocker.update({ cardId: card.id }).set({ status: Blocker.Statuses.RESOLVED });
    const retried = await sync(fixture, blocked);

    expect(retried.listId).to.equal(fixture.closed.id);
    expect(retried.githubIssue.pending).to.equal(false);
    expect(github.writes()).to.deep.equal(['createIssue']);
  });

  it('대상 리스트가 없음(discard 없는 보드에서 not_planned) → pending, PATCH 없음', async () => {
    const fixture = await createFixture({ withDiscard: false });
    const card = await sync(fixture, await createCard(fixture, fixture.task));
    const remoteIssue = github.remoteChange(1, { state: 'closed', state_reason: 'not_planned' });

    const synced = await sync(fixture, card, { remoteIssue });

    expect(synced.listId).to.equal(fixture.task.id);
    expect(synced.githubIssue).to.include({ state: 'not_planned', pending: true });
    expect(github.writes()).to.deep.equal(['createIssue']);
  });

  it('사람이 discard로 옮김(pending 없음) → 이슈를 not_planned로 닫는다', async () => {
    const fixture = await createFixture();
    const card = await sync(fixture, await createCard(fixture, fixture.task));
    await moveDirectly(card, fixture.discard);

    const synced = await sync(fixture, card);

    expect(github.writeCalls()[1]).to.deep.include({
      method: 'updateIssue',
      number: 1,
      fields: { state: 'closed', state_reason: 'not_planned' },
    });
    expect(synced.githubIssue).to.include({ state: 'not_planned', pending: false });
  });

  it('pending 중 사람이 옮기면 Planka가 이긴다 → PATCH', async () => {
    const fixture = await createFixture();
    const card = await sync(fixture, await createCard(fixture, fixture.task));
    await Blocker.create({ cardId: card.id, reason: '대기' });
    const remoteIssue = github.remoteChange(1, { state: 'closed', state_reason: 'completed' });
    const pendingCard = await sync(fixture, card, { remoteIssue });
    await Blocker.update({ cardId: card.id }).set({ status: Blocker.Statuses.RESOLVED });
    await moveByHuman(fixture, pendingCard, fixture.task, fixture.backlog);

    const synced = await sync(fixture, pendingCard);

    expect(github.writeCalls()[1]).to.deep.include({
      method: 'updateIssue',
      fields: { state: 'open' },
    });
    expect(synced.listId).to.equal(fixture.backlog.id);
    expect(synced.githubIssue).to.include({ state: 'open', pending: false });
  });

  it('사람이 옮긴 뒤 늦게 돈 훅은 그사이 주기 작업이 받은 GitHub 변경(반영 대기)을 되돌리지 않는다', async () => {
    const fixture = await createFixture();
    const card = await sync(fixture, await createCard(fixture, fixture.task));
    // 사람이 backlog 로 옮겼다. 그 훅은 앞선 동기화 뒤에 줄을 서므로 요청한 값을 받아 두었다가 나중에 돌린다.
    const hookInputs = [];
    const { scheduleCardSync } = sails.helpers.githubSync;
    sails.helpers.githubSync.scheduleCardSync = { with: (inputs) => hookInputs.push(inputs) };
    let moved;

    try {
      moved = await moveByHuman(fixture, card, fixture.task, fixture.backlog);
    } finally {
      sails.helpers.githubSync.scheduleCardSync = scheduleCardSync;
    }

    // 훅보다 먼저 돈 주기 작업이 그 뒤 GitHub 에서 닫힌 것을 받았지만 블로커 때문에 옮기지 못했다
    await Blocker.create({ cardId: card.id, reason: '대기' });
    const remoteIssue = github.remoteChange(1, { state: 'closed', state_reason: 'completed' });
    await sync(fixture, moved, { remoteIssue });

    const synced = await sync(fixture, moved, hookInputs[0]);

    expect(github.writes()).to.deep.equal(['createIssue']);
    expect(synced.githubIssue).to.include({ state: 'completed', pending: true });
  });

  it('오래된 remoteIssue(updated_at <= 저장값) → 무시', async () => {
    const fixture = await createFixture();
    const card = await sync(fixture, await createCard(fixture, fixture.task));
    const staleIssue = github.past(1, { state: 'closed', state_reason: 'completed' });

    const synced = await sync(fixture, card, { remoteIssue: staleIssue });

    expect(synced.listId).to.equal(fixture.task.id);
    expect(synced.githubIssue).to.include({ state: 'open', pending: false });
  });

  it('우리가 닫은 그 초에 받아 둔 옛 목록(같은 초, 열림)은 이슈를 다시 읽어 확인하고 다시 열지 않는다', async () => {
    const fixture = await createFixture();
    const card = await sync(fixture, await createCard(fixture, fixture.task));
    await moveDirectly(card, fixture.closed);
    const closedCard = await sync(fixture, card);
    // 주기 작업이 닫기 직전(같은 초)에 받아 둔 목록에는 아직 열린 이슈로 있다
    const staleIssue = {
      ...github.past(1, { state: 'open', state_reason: null }),
      updated_at: closedCard.githubIssue.updatedAt,
    };

    const synced = await sync(fixture, closedCard, { remoteIssue: staleIssue });

    expect(synced.listId).to.equal(fixture.closed.id);
    expect(synced.githubIssue).to.include({ state: 'completed', pending: false });
    expect(github.writes()).to.deep.equal(['createIssue', 'updateIssue']);
    expect(github.methods()).to.include('getIssue');
  });

  it('만든 그 초에 GitHub 자동화가 닫으면(같은 초, 닫힘) 다시 읽은 이슈로 카드를 옮긴다', async () => {
    const fixture = await createFixture();
    const card = await sync(fixture, await createCard(fixture, fixture.task));
    const remoteIssue = github.remoteChange(
      1,
      { state: 'closed', state_reason: 'completed' },
      card.githubIssue.updatedAt,
    );

    const synced = await sync(fixture, card, { remoteIssue });

    expect(synced.listId).to.equal(fixture.closed.id);
    expect(synced.githubIssue).to.include({ state: 'completed', pending: false });
  });

  it('대기열에서 늦게 돈 동기화는 그사이 끊긴 연결의 옛 저장소에 쓰지 않는다', async () => {
    const fixture = await createFixture();
    const card = await sync(fixture, await createCard(fixture, fixture.task));
    // 앞 작업을 기다리는 사이 관리자가 연결을 끊고, 누군가 카드에 비공개 내용을 적었다
    await Board.qm.updateOne(fixture.board.id, {
      githubRepository: null,
      githubLinkedAt: null,
      githubLinkedByUserId: null,
      githubSyncedAt: null,
    });
    await Card.qm.updateOne(card.id, { description: '연결 해제 뒤 적은 내용' });

    const callCount = github.calls.length;

    // fixture.board 는 작업이 잡힐 때 읽은, 아직 연결돼 있던 보드 값이다
    await sync(fixture, card);

    expect(github.calls).to.have.lengthOf(callCount);
  });

  it('대기열에 있는 사이 주기 작업이 동기화를 멈추면(공개 전환 등) 쓰지 않는다', async () => {
    const fixture = await createFixture();
    const card = await createCard(fixture, fixture.task, { description: '비공개 내용' });
    // 훅이 보드를 읽은 뒤(오류 없음) 앞 작업을 기다리는 사이 주기 작업이 오류를 저장했다
    await Board.qm.updateOne(fixture.board.id, { githubSyncError: 'publicRepositoryNotConfirmed' });

    await sync(fixture, card);

    expect(github.writes()).to.deep.equal([]);
  });

  it('공개 동의 없이 연결한 보드는 쓰기 직전에 저장소가 공개로 바뀌었는지 보고 쓰지 않는다', async () => {
    const fixture = await createFixture();
    const card = await createCard(fixture, fixture.task, { description: '비공개 내용' });
    // 연결 뒤 공개로 바뀌었지만 주기 작업이 아직 못 봤다(보드에 오류 없음)
    github.repository = { ...github.repository, private: false };

    await sync(fixture, card);

    expect(github.writes()).to.deep.equal([]);
    expect(github.methods()).to.include('getRepository');
  });

  it('주기 작업(저장소를 이미 확인)이나 공개에 동의한 보드는 쓰기 전에 저장소를 다시 묻지 않는다', async () => {
    const checked = await createFixture();
    const confirmed = await createFixture({ publicConfirmed: true });

    await sync(checked, await createCard(checked, checked.task), { isRepositoryChecked: true });
    await sync(confirmed, await createCard(confirmed, confirmed.task));

    expect(github.methods()).to.not.include('getRepository');
    expect(github.writes()).to.deep.equal(['createIssue', 'createIssue']);
  });

  it('이슈를 만들기 전 표식을 찾는 사이 연결이 끊기면 옛 저장소에 만들지 않는다', async () => {
    const fixture = await createFixture();
    const card = await createCard(fixture, fixture.task);
    const { listIssuesSince } = github;
    github.listIssuesSince = async (...args) => {
      await Board.qm.updateOne(fixture.board.id, {
        githubRepository: null,
        githubLinkedAt: null,
        githubLinkedByUserId: null,
        githubSyncedAt: null,
      });
      return listIssuesSince(...args);
    };

    await sync(fixture, card);

    expect(github.writes()).to.deep.equal([]);
  });

  it('GitHub 요청 도중 카드가 다른 보드로 가면 카드 변경은 새 보드에만 알린다', async () => {
    const fixture = await createFixture();
    const other = await createFixture();
    const card = await sync(fixture, await createCard(fixture, fixture.task));
    await Card.qm.updateOne(card.id, { name: '새 이름' });

    // 제목 PATCH 가 나가 있는 사이 카드가 옮겨지고, 옛 보드 사람은 못 볼 내용이 적힌다
    const { updateIssue } = github;
    github.updateIssue = async (...args) => {
      await Card.qm.updateOne(card.id, {
        boardId: other.board.id,
        listId: other.task.id,
        description: '옮긴 뒤 적은 내용',
      });
      return updateIssue(...args);
    };

    const rooms = [];
    const { broadcast } = sails.sockets;
    sails.sockets.broadcast = (room, event) => rooms.push(`${room} ${event}`);

    try {
      await sync(fixture, card);
    } finally {
      sails.sockets.broadcast = broadcast;
    }

    expect(rooms).to.deep.equal([`board:${other.board.id} cardUpdate`]);
  });

  it('카드 이름 변경 → title·body PATCH, 같은 내용이면 PATCH 없음', async () => {
    const fixture = await createFixture();
    const card = await sync(fixture, await createCard(fixture, fixture.task));

    await sync(fixture, card);
    expect(github.writes()).to.deep.equal(['createIssue']);

    await Card.qm.updateOne(card.id, { name: '새 이름' });
    const synced = await sync(fixture, card);
    const patch = github.writeCalls()[1];

    expect(patch.method).to.equal('updateIssue');
    expect(patch.fields.title).to.equal('새 이름');
    expect(extractCardIdFromBody(patch.fields.body, secret())).to.equal(card.id);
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
    expect(github.writes()).to.deep.equal(['createIssue', 'updateIssue']);
  });

  it('내용 PATCH 응답을 기다리는 사이 사람이 옮기면 늦게 온 응답이 그 이동을 덮지 않는다', async () => {
    const fixture = await createFixture();
    const card = await sync(fixture, await createCard(fixture, fixture.task));
    await Blocker.create({ cardId: card.id, reason: '대기' });
    const remoteIssue = github.remoteChange(1, { state: 'closed', state_reason: 'completed' });
    const pendingCard = await sync(fixture, card, { remoteIssue });
    await Blocker.update({ cardId: card.id }).set({ status: Blocker.Statuses.RESOLVED });
    await Card.qm.updateOne(card.id, { name: '새 이름' });
    // 제목 PATCH 가 나가 있는 사이 사람이 다시 하려고 backlog 로 옮겼다
    const { updateIssue } = github;
    github.updateIssue = async (...args) => {
      github.updateIssue = updateIssue;
      await moveByHuman(fixture, await Card.qm.getOneById(card.id), fixture.task, fixture.backlog);
      return updateIssue(...args);
    };

    const synced = await sync(fixture, pendingCard);
    // 그 이동의 훅이 돌면 사람이 옮긴 리스트를 따라 이슈를 다시 연다
    const reopened = await sync(fixture, synced);

    expect(synced.listId).to.equal(fixture.backlog.id);
    expect(synced.githubIssue.pending).to.equal(false);
    expect(reopened.listId).to.equal(fixture.backlog.id);
    expect(github.writeCalls().pop().fields).to.deep.equal({ state: 'open' });
  });

  it('githubIssue 없는 카드 + 표식 이슈 → 연결 복구, 새 이슈를 만들지 않음', async () => {
    const fixture = await createFixture();
    const card = await createCard(fixture, fixture.task);
    const remoteIssue = await github.createIssue('o/r', {
      title: '카드',
      body: signedBody(card.id),
    });
    github.calls.length = 0;

    const synced = await sync(fixture, card, { remoteIssue });

    expect(github.methods()).to.not.include('createIssue');
    expect(synced.githubIssue).to.include({ repository: 'o/r', number: 1, state: 'open' });
    expect(synced.githubIssue.pending).to.equal(false);
  });

  it('연결 이전 카드는 서명이 맞는 표식 이슈라도 복구하지 않는다(내용을 게시하지 않음)', async () => {
    const fixture = await createFixture({ linkedAt: Date.now() + HOUR_MS });
    const card = await createCard(fixture, fixture.task, { description: '비공개 내용' });
    const remoteIssue = await github.createIssue('o/r', { title: 'x', body: signedBody(card.id) });
    github.calls.length = 0;

    const synced = await sync(fixture, card, { remoteIssue });

    expect(synced.githubIssue).to.equal(null);
    expect(github.calls).to.have.lengthOf(0);
  });

  it('서명 없는(위조) 표식 이슈에는 묶지 않고 새 이슈를 만든다', async () => {
    const fixture = await createFixture();
    const card = await createCard(fixture, fixture.task);
    const remoteIssue = await github.createIssue('o/r', {
      title: 'x',
      body: `<!-- planka-card:${card.id} -->`,
    });
    github.calls.length = 0;

    const synced = await sync(fixture, card, { remoteIssue });

    expect(github.writes()).to.deep.equal(['createIssue']);
    expect(synced.githubIssue.number).to.equal(2);
  });

  it('앞선 생성 요청의 응답을 못 받았어도(표식 이슈가 이미 있음) 이슈를 다시 만들지 않는다', async () => {
    const fixture = await createFixture();
    const card = await createCard(fixture, fixture.task);
    // POST 는 GitHub 에 닿았지만 응답 전에 끊겼다
    const lostIssue = await github.createIssue('o/r', { title: '카드', body: signedBody(card.id) });
    github.calls.length = 0;

    const synced = await sync(fixture, card);

    expect(github.writes()).to.not.include('createIssue');
    expect(synced.githubIssue).to.include({ number: lostIssue.number, state: 'open' });
  });

  it('복구한 이슈가 그사이 GitHub 에서 닫혔으면 다시 열지 않고 카드를 옮긴다', async () => {
    const fixture = await createFixture();
    const card = await createCard(fixture, fixture.task);
    const lostIssue = await github.createIssue('o/r', { title: '카드', body: signedBody(card.id) });
    const remoteIssue = github.remoteChange(lostIssue.number, {
      state: 'closed',
      state_reason: 'completed',
    });
    github.calls.length = 0;

    const synced = await sync(fixture, card, { remoteIssue });

    expect(synced.listId).to.equal(fixture.closed.id);
    expect(synced.githubIssue).to.include({ state: 'completed', pending: false });
    expect(github.writeCalls().filter(({ fields }) => fields.state)).to.have.lengthOf(0);
  });

  it('내용 PATCH 가 실패해도(쓰기 권한 없음) 이미 알게 된 GitHub 닫힘은 반영한다', async () => {
    const fixture = await createFixture();
    const card = await sync(fixture, await createCard(fixture, fixture.task));
    await Card.qm.updateOne(card.id, { name: '보내지 못한 새 이름' });
    const remoteIssue = github.remoteChange(1, { state: 'closed', state_reason: 'completed' });
    github.error = new GithubApiError({
      method: 'PATCH',
      path: '/repos/o/r/issues/1',
      status: 403,
      isRateLimited: false,
    });

    const synced = await sync(fixture, card, { remoteIssue });

    expect(synced.listId).to.equal(fixture.closed.id);
    expect(synced.githubIssue).to.include({ state: 'completed', pending: false });
  });

  it('여러 카드의 동기화가 겹쳐도 GitHub 요청은 한 번에 하나씩 나간다', async () => {
    const fixture = await createFixture();
    const cards = await Promise.all([1, 2, 3].map(() => createCard(fixture, fixture.task)));
    let inFlight = 0;
    let maxInFlight = 0;
    const track =
      (fn) =>
      async (...args) => {
        inFlight += 1;
        maxInFlight = Math.max(maxInFlight, inFlight);
        await new Promise((resolve) => {
          setTimeout(resolve, 20);
        });
        inFlight -= 1;
        return fn(...args);
      };
    github.createIssue = track(github.createIssue);
    github.listIssuesSince = track(github.listIssuesSince);

    await Promise.all(cards.map((card) => sync(fixture, card)));

    expect(maxInFlight).to.equal(1);
    expect(github.writes()).to.deep.equal(['createIssue', 'createIssue', 'createIssue']);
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
