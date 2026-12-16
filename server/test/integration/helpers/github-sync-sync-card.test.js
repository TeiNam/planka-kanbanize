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

  // 동기화는 토큰이 있는 동안만 GitHub 에 쓴다(픽스처 프로젝트에 테스트 토큰이 들어 있다)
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
      actorUser: user,
      client: github,
      ...inputs,
    });

  it('작업을 기다리는 사이 관리자가 토큰을 지웠으면 GitHub 에 보내지 않고, 건너뛰지 않고 알린다(주기 작업이 조회 시각을 넘기지 않게)', async () => {
    const fixture = await createFixture();
    const card = await createCard(fixture, fixture.task);
    github.removeToken();

    const error = await sync(fixture, card).catch((e) => e);

    expect(error.isTokenRemoved).to.equal(true);
    expect(github.calls).to.deep.equal([]);
    expect((await Card.qm.getOneById(card.id)).githubIssue).to.not.exist;
  });

  // 사람이 옮긴 것처럼 리스트만 바꾼다(블로커 검사 없이)
  const moveDirectly = async (card, list) => {
    const { card: moved } = await Card.qm.updateOne(card.id, { listId: list.id });
    return moved;
  };

  // 화면에서 옮긴 것처럼 이동 기록도 남긴다(작업 리스트를 거쳤는지는 이 기록으로 본다)
  const moveLogged = async (card, fromList, toList) => {
    await CardMovementLog.qm.createOne({
      cardId: card.id,
      boardId: card.boardId,
      fromListId: fromList.id,
      toListId: toList.id,
      userId: user.id,
      movedAt: new Date().toISOString(),
    });
    return moveDirectly(card, toList);
  };

  const unlink = (fixture) =>
    Board.qm.updateOne(fixture.board.id, {
      githubRepository: null,
      githubLinkedAt: null,
      githubLinkedByUserId: null,
      githubSyncedAt: null,
      githubRepositoryId: null,
    });

  // 이전 버전에서 저장한 링크(저장소 id 없음)
  const linkLegacyIssue = (card, issue) =>
    Card.qm.updateOne(card.id, {
      githubIssue: {
        repository: 'o/r',
        number: issue.number,
        state: 'open',
        pending: false,
        contentHash: buildContentHash(card),
        updatedAt: issue.updated_at,
      },
    });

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

  it('저장소 id 가 없는 옛 링크는 이슈의 서명 표식이 이 카드 것이면 지금 저장소 id 를 채운다', async () => {
    const fixture = await createFixture({ repositoryId: '1' });
    const card = await createCard(fixture, fixture.task);
    const issue = await github.createIssue('o/r', { title: '카드', body: signedBody(card.id) });
    await linkLegacyIssue(card, issue);

    const synced = await sync(fixture, card);

    expect(synced.githubIssue).to.include({ repository: 'o/r', repositoryId: '1', number: 1 });
    expect(github.writes()).to.deep.equal(['createIssue']);
  });

  it('저장소 id 가 없는 옛 링크가 같은 이름의 다른 저장소 이슈를 가리키면(표식이 다름) 쓰거나 옮기지 않는다', async () => {
    // 옛 저장소가 지워지고 같은 이름의 다른 저장소(id 2)로 다시 연결했다
    const fixture = await createFixture({ repositoryId: '2' });
    github.repository = { ...github.repository, id: 2 };
    const card = await createCard(fixture, fixture.task);
    const issue = await github.createIssue('o/r', {
      title: '남의 이슈',
      body: '다른 사람이 쓴 이슈',
    });
    await linkLegacyIssue(card, issue);
    await Card.qm.updateOne(card.id, { name: '새 이름' });
    const remoteIssue = github.remoteChange(1, { state: 'closed', state_reason: 'completed' });

    const synced = await sync(fixture, card, { remoteIssue });

    expect(github.writes()).to.deep.equal(['createIssue']);
    expect(synced.listId).to.equal(fixture.task.id);
    expect(synced.githubIssue).to.not.have.property('repositoryId');
  });

  it('옛 링크는 받아 둔 목록의 이슈 본문으로 확인한다(따로 읽다 실패해 그 GitHub 변경을 놓치지 않음)', async () => {
    const fixture = await createFixture();
    const card = await createCard(fixture, fixture.task);
    const issue = await github.createIssue('o/r', { title: '카드', body: signedBody(card.id) });
    await linkLegacyIssue(card, issue);
    const remoteIssue = github.remoteChange(1, { state: 'closed', state_reason: 'completed' });
    github.getIssue = async () => {
      throw new GithubApiError({
        method: 'GET',
        path: '/repos/o/r/issues/1',
        status: 403,
        isRateLimited: false,
      });
    };

    const synced = await sync(fixture, await Card.qm.getOneById(card.id), { remoteIssue });

    expect(synced.listId).to.equal(fixture.closed.id);
    expect(synced.githubIssue).to.include({ state: 'completed', repositoryId: '1' });
  });

  it('저장소 이름을 바꿔 새 이름으로 다시 연결해도(id 같음) 이슈를 이어 맞추고 저장한 이름을 고친다', async () => {
    const fixture = await createFixture({ repositoryId: '1' });
    const card = await sync(fixture, await createCard(fixture, fixture.task));
    github.repository = { ...github.repository, full_name: 'o/renamed' };
    const relinked = await Board.qm.updateOne(fixture.board.id, {
      githubRepository: 'o/renamed',
      githubLinkedAt: new Date().toISOString(),
    });
    await Card.qm.updateOne(card.id, { name: '새 이름' });

    const synced = await sync({ ...fixture, board: relinked }, card);

    expect(github.writeCalls().pop()).to.deep.include({
      method: 'updateIssue',
      repository: 'o/renamed',
      number: 1,
    });
    expect(synced.githubIssue).to.include({ repository: 'o/renamed', repositoryId: '1' });
  });

  it('주기를 시작한 뒤 만든 리스트로 옮긴 카드도 GitHub 닫힘을 반영한다(리스트를 새로 읽음)', async () => {
    const fixture = await createFixture();
    const card = await sync(fixture, await createCard(fixture, fixture.task));
    // fixture.lists 를 읽은 뒤 새 리스트가 생기고 카드가 그리로 옮겨졌다
    const review = await List.qm.createOne({
      boardId: fixture.board.id,
      type: List.Types.TASK,
      position: 150000,
      name: 'Review',
    });
    await moveDirectly(card, review);
    const remoteIssue = github.remoteChange(1, { state: 'closed', state_reason: 'completed' });

    const synced = await sync(fixture, card, { remoteIssue });

    expect(synced.listId).to.equal(fixture.closed.id);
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
    const card = await sync(fixture, await createCard(fixture, fixture.task));
    await moveDirectly(card, fixture.backlog);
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

  it('같은 초 이슈를 다시 읽다 GitHub 가 5xx 로 실패하면 넘기지 않고 던진다(주기 작업이 그 구간을 다시 받게)', async () => {
    const fixture = await createFixture();
    const card = await sync(fixture, await createCard(fixture, fixture.task));
    const remoteIssue = github.remoteChange(
      1,
      { state: 'closed', state_reason: 'completed' },
      card.githubIssue.updatedAt,
    );
    github.getIssue = async () => {
      throw new GithubApiError({
        method: 'GET',
        path: '/repos/o/r/issues/1',
        status: 502,
        isRateLimited: false,
      });
    };

    const error = await sync(fixture, card, { remoteIssue }).catch((e) => e);

    expect(String(error && error.message)).to.include('502');
  });

  // 토큰을 바꾸는 사이 옛 토큰으로 나간 요청(401)이나 저장소를 못 보는 새 토큰(404)도 그 변경을 판단하지 못한 것이다
  [401, 404].forEach((status) => {
    it(`같은 초 이슈를 다시 읽다 ${status} 로 실패해도 넘기지 않고 던진다(건너뛰면 조회 시각이 넘어가 그 변경을 잃는다)`, async () => {
      const fixture = await createFixture();
      const card = await sync(fixture, await createCard(fixture, fixture.task));
      const remoteIssue = github.remoteChange(
        1,
        { state: 'closed', state_reason: 'completed' },
        card.githubIssue.updatedAt,
      );
      github.getIssue = async () => {
        throw new GithubApiError({
          method: 'GET',
          path: '/repos/o/r/issues/1',
          status,
          isRateLimited: false,
        });
      };

      const error = await sync(fixture, card, { remoteIssue }).catch((e) => e);

      expect(String(error && error.message)).to.include(String(status));
    });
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

  it('공개에 동의한 보드도 쓰기 전에 저장소를 확인한다(같은 이름의 다른 저장소에 쓰지 않음)', async () => {
    const fixture = await createFixture({ publicConfirmed: true, repositoryId: '1' });
    const card = await createCard(fixture, fixture.task, { description: '비공개 내용' });
    // 연결한 저장소가 지워지고 같은 이름의 다른 저장소가 생겼다
    github.repository = { ...github.repository, id: 2, private: false };

    await sync(fixture, card);

    expect(github.writes()).to.deep.equal([]);
    expect(github.methods()).to.include('getRepository');
  });

  it('한 번 실행에 쓰기가 여러 번이어도 저장소는 한 번만 묻는다', async () => {
    const fixture = await createFixture();
    const card = await sync(fixture, await createCard(fixture, fixture.task));
    await Card.qm.updateOne(card.id, { name: '새 이름' });
    await moveDirectly(card, fixture.closed);
    github.calls.length = 0;

    await sync(fixture, card);

    expect(github.writes()).to.deep.equal(['updateIssue', 'updateIssue']);
    expect(github.methods().filter((method) => method === 'getRepository')).to.have.lengthOf(1);
  });

  it('쓰기 직전 저장소를 묻는 사이 연결이 끊기면 쓰지 않는다', async () => {
    const fixture = await createFixture();
    const card = await createCard(fixture, fixture.task, { description: '비공개 내용' });
    const { getRepository } = github;
    github.getRepository = async (repository) => {
      const githubRepository = await getRepository(repository);
      await unlink(fixture);
      return githubRepository;
    };

    await sync(fixture, card);

    expect(github.writes()).to.deep.equal([]);
  });

  it('저장소 id 를 모르는 보드(이전 버전에서 연결, 첫 주기 전)는 같은 이름의 다른 저장소일 수 있어 쓰지 않는다', async () => {
    const fixture = await createFixture({ repositoryId: null });
    const card = await createCard(fixture, fixture.task, { description: '비공개 내용' });

    await sync(fixture, card);

    expect(github.writes()).to.deep.equal([]);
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

  it('잃어버린 이슈를 표식으로 찾는 사이 연결이 끊기면 그 이슈에 카드 내용을 보내지 않는다', async () => {
    const fixture = await createFixture();
    const card = await createCard(fixture, fixture.task, { description: '비공개 내용' });
    // 앞선 POST 는 닿았지만 응답을 못 받았다. 복구한 링크는 내용 해시가 없어 내용을 다시 보내려 한다.
    await github.createIssue('o/r', { title: '카드', body: signedBody(card.id) });
    const { listIssuesSince } = github;
    github.listIssuesSince = async (...args) => {
      await unlink(fixture);
      return listIssuesSince(...args);
    };

    await sync(fixture, card);

    expect(github.writes()).to.deep.equal(['createIssue']);
  });

  it('표식을 찾는 사이 카드가 연결 안 된 보드로 옮겨지면 옛 저장소에 이슈를 만들지 않는다', async () => {
    const fixture = await createFixture();
    const other = await createFixture();
    await unlink(other);
    const card = await createCard(fixture, fixture.task, { description: '옮긴 뒤에는 비공개' });
    const { listIssuesSince } = github;
    github.listIssuesSince = async (...args) => {
      await Card.qm.updateOne(card.id, { boardId: other.board.id, listId: other.task.id });
      return listIssuesSince(...args);
    };

    await sync(fixture, card);

    expect(github.writes()).to.deep.equal([]);
  });

  it('쓰기 직전 저장소를 묻는 사이 백로그로 돌아온 카드는 이슈를 만들지 않는다', async () => {
    const fixture = await createFixture();
    const card = await createCard(fixture, fixture.task);
    const { getRepository } = github;
    github.getRepository = async (...args) => {
      await moveDirectly(card, fixture.backlog);
      return getRepository(...args);
    };

    await sync(fixture, card);

    expect(github.writes()).to.be.empty;
    expect((await Card.qm.getOneById(card.id)).githubIssue).to.equal(null);
  });

  it('대기열에 있는 사이 다시 연결되면(새 연결·다른 사용자) 옛 연결로 잡힌 작업은 쓰지 않는다', async () => {
    const fixture = await createFixture();
    const card = await sync(fixture, await createCard(fixture, fixture.task));
    await Card.qm.updateOne(card.id, { name: '새 이름' });
    const otherUser = await createGithubUser();
    await Board.qm.updateOne(fixture.board.id, {
      githubLinkedAt: new Date().toISOString(),
      githubLinkedByUserId: otherUser.id,
    });

    // fixture.board 는 작업이 잡힐 때 읽은 옛 연결이다
    await sync(fixture, card);

    expect(github.writes()).to.deep.equal(['createIssue']);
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

  it('내용 PATCH 를 기다리는 사이 사람이 옮기고 GitHub 에서도 닫혔으면, 늦게 안 닫힘을 반영 대기로 남긴다(다시 열지 않음)', async () => {
    const fixture = await createFixture();
    const card = await sync(fixture, await createCard(fixture, fixture.task));
    await Card.qm.updateOne(card.id, { name: '새 이름' });
    // 제목 PATCH 가 나가 있는 사이 GitHub 에서 닫히고, 사람이 backlog 로 옮겼다(바라는 상태는 그대로 열림)
    const { updateIssue } = github;
    github.updateIssue = async (...args) => {
      github.updateIssue = updateIssue;
      github.remoteChange(1, { state: 'closed', state_reason: 'completed' });
      await moveByHuman(fixture, await Card.qm.getOneById(card.id), fixture.task, fixture.backlog);
      return updateIssue(...args);
    };

    const synced = await sync(fixture, card);
    const next = await sync(fixture, synced);

    expect(synced.githubIssue).to.include({ state: 'completed', pending: true });
    expect(next.listId).to.equal(fixture.closed.id);
    expect(github.writeCalls().filter(({ fields }) => fields && fields.state)).to.have.lengthOf(0);
  });

  it('내용 PATCH 를 기다리는 사이 리스트가 (카드와 함께) 다른 보드로 가면 옛 보드의 리스트로 옮기지 않는다', async () => {
    const fixture = await createFixture();
    const card = await sync(fixture, await createCard(fixture, fixture.task));
    const otherBoard = await Board.create({
      projectId: fixture.project.id,
      position: 131072,
      name: '다른 보드',
    }).fetch();
    await Card.qm.updateOne(card.id, { name: '새 이름' });
    // 제목 PATCH 가 나가 있는 사이 GitHub 에서 닫히고, 카드가 있는 리스트가 다른 보드로 옮겨졌다
    const { updateIssue } = github;
    github.updateIssue = async (...args) => {
      github.updateIssue = updateIssue;
      github.remoteChange(1, { state: 'closed', state_reason: 'completed' });
      await List.update({ id: fixture.task.id }).set({ boardId: otherBoard.id });
      await Card.update({ listId: fixture.task.id }).set({ boardId: otherBoard.id });
      return updateIssue(...args);
    };

    const synced = await sync(fixture, card);

    expect(synced.boardId).to.equal(otherBoard.id);
    expect(synced.listId).to.equal(fixture.task.id);
  });

  it('내용 PATCH 를 기다리는 사이 연결이 끊기면 옛 연결의 이슈 상태로 카드를 옮기지 않는다', async () => {
    const fixture = await createFixture();
    const card = await sync(fixture, await createCard(fixture, fixture.task));
    await Card.qm.updateOne(card.id, { name: '새 이름' });
    // 제목 PATCH 가 나가 있는 사이 GitHub 에서 닫히고 보드 연결이 끊겼다
    const { updateIssue } = github;
    github.updateIssue = async (...args) => {
      github.updateIssue = updateIssue;
      github.remoteChange(1, { state: 'closed', state_reason: 'completed' });
      await unlink(fixture);
      return updateIssue(...args);
    };

    const synced = await sync(fixture, card);

    expect(synced.listId).to.equal(fixture.task.id);
  });

  describe('내용 PATCH 를 기다리는 사이 보드가 바뀌면 상태 동작 전에 다시 본다', () => {
    // 다음 updateIssue 한 번이 나가 있는 사이 GitHub·보드에 일이 생긴다
    const duringNextPatch = (fn) => {
      const { updateIssue } = github;
      github.updateIssue = async (...args) => {
        github.updateIssue = updateIssue;
        await fn();
        return updateIssue(...args);
      };
    };

    const renamedSyncedCard = async (fixture, values = {}) => {
      const card = await sync(fixture, await createCard(fixture, fixture.task));
      const { card: renamed } = await Card.qm.updateOne(card.id, { name: '새 이름', ...values });
      return renamed;
    };

    it('동기화를 멈추는 오류(repositoryArchived)가 생기면 옮기지 않고 반영 대기로 남긴다', async () => {
      const fixture = await createFixture();
      const card = await renamedSyncedCard(fixture);
      duringNextPatch(async () => {
        github.remoteChange(1, { state: 'closed', state_reason: 'completed' });
        await Board.qm.updateOne(fixture.board.id, { githubSyncError: 'repositoryArchived' });
      });

      const synced = await sync(fixture, card);

      expect(synced.listId).to.equal(fixture.task.id);
      expect((await Card.qm.getOneById(card.id)).githubIssue).to.include({
        state: 'completed',
        pending: true,
      });
    });

    it('같은 저장소로 다시 연결되면(연결 시각이 바뀜) 옛 연결의 이슈 상태로 옮기지 않는다', async () => {
      const fixture = await createFixture();
      const card = await renamedSyncedCard(fixture);
      duringNextPatch(async () => {
        github.remoteChange(1, { state: 'closed', state_reason: 'completed' });
        await Board.qm.updateOne(fixture.board.id, { githubLinkedAt: new Date().toISOString() });
      });

      const synced = await sync(fixture, card);

      expect(synced.listId).to.equal(fixture.task.id);
    });

    it('그사이 연결한 사용자가 비활성되면 그 사용자로 카드를 옮기지 않고 반영 대기로 남긴다', async () => {
      // 다른 테스트가 쓰는 사용자를 비활성하지 않게 이 테스트만의 연결 사용자를 쓴다
      const linkedUser = await createGithubUser();
      const fixture = await createGithubFixture({ user: linkedUser });
      const card = await renamedSyncedCard(fixture);
      duringNextPatch(async () => {
        github.remoteChange(1, { state: 'closed', state_reason: 'completed' });
        await User.qm.updateOne(linkedUser.id, { isDeactivated: true });
      });

      const synced = await sync(fixture, card, { actorUser: linkedUser });

      expect(synced.listId).to.equal(fixture.task.id);
      expect((await Card.qm.getOneById(card.id)).githubIssue).to.include({
        state: 'completed',
        pending: true,
      });
      expect(await Action.find({ cardId: card.id, type: Action.Types.MOVE_CARD })).to.be.empty;
    });

    it('보드의 연결 사용자 문제 표시(linkedUserUnavailable)만으로는 막지 않는다: 사용자가 지금 활성이면 GitHub 닫힘으로 카드를 옮긴다', async () => {
      const fixture = await createFixture();
      const card = await renamedSyncedCard(fixture);
      duringNextPatch(async () => {
        github.remoteChange(1, { state: 'closed', state_reason: 'completed' });
        await Board.qm.updateOne(fixture.board.id, { githubSyncError: 'linkedUserUnavailable' });
      });

      const synced = await sync(fixture, card);

      expect(synced.listId).to.equal(fixture.closed.id);
    });

    it('연결 사용자 문제(linkedUserUnavailable)는 막지 않는다: 사람이 닫은 카드의 상태를 GitHub 로 보낸다', async () => {
      const fixture = await createFixture();
      const card = await renamedSyncedCard(fixture, { listId: fixture.closed.id });
      duringNextPatch(() =>
        Board.qm.updateOne(fixture.board.id, { githubSyncError: 'linkedUserUnavailable' }),
      );

      await sync(fixture, card);

      expect(github.writes()).to.deep.equal(['createIssue', 'updateIssue', 'updateIssue']);
      expect(github.writeCalls()[2].fields).to.deep.equal({
        state: 'closed',
        state_reason: 'completed',
      });
    });
  });

  it('내용 PATCH 를 기다리는 사이 리스트가 닫힘 리스트로 바뀌고 GitHub 에서도 닫혔으면 이슈를 다시 열지 않는다', async () => {
    const fixture = await createFixture();
    const card = await sync(fixture, await createCard(fixture, fixture.task));
    await Card.qm.updateOne(card.id, { name: '새 이름' });
    const { updateIssue } = github;
    github.updateIssue = async (...args) => {
      github.updateIssue = updateIssue;
      github.remoteChange(1, { state: 'closed', state_reason: 'completed' });
      await List.update({ id: fixture.task.id }).set({ type: List.Types.CLOSED });
      return updateIssue(...args);
    };

    const synced = await sync(fixture, card);

    expect(synced.githubIssue).to.include({ state: 'completed', pending: false });
    expect(github.writeCalls().filter(({ fields }) => fields && fields.state)).to.have.lengthOf(0);
  });

  it('반영 대기를 저장하는 순간 사람이 옮겨도 그 이동이 끈 반영 대기를 되살리지 않는다', async () => {
    const fixture = await createFixture();
    const card = await sync(fixture, await createCard(fixture, fixture.task));
    await Blocker.create({ cardId: card.id, reason: '대기' });
    const remoteIssue = github.remoteChange(1, { state: 'closed', state_reason: 'completed' });
    await sync(fixture, card, { remoteIssue });
    await Blocker.update({ cardId: card.id }).set({ status: Blocker.Statuses.RESOLVED });
    await Card.qm.updateOne(card.id, { name: '새 이름' });
    // 내용 PATCH 응답을 저장하기 직전(카드를 다시 읽은 뒤) 사람이 backlog 로 옮기며 반영 대기를 껐다
    const { updateOne } = Card.qm;
    let isMoved = false;
    Card.qm.updateOne = async (criteria, values) => {
      if (!isMoved && Object.keys(values).length === 1 && values.githubIssue) {
        isMoved = true;
        const current = await Card.qm.getOneById(card.id);
        await updateOne(card.id, {
          listId: fixture.backlog.id,
          githubIssue: { ...current.githubIssue, pending: false },
        });
      }

      return updateOne(criteria, values);
    };

    let synced;

    try {
      synced = await sync(fixture, card);
    } finally {
      Card.qm.updateOne = updateOne;
    }

    const next = await sync(fixture, synced);

    expect(synced.githubIssue.pending).to.equal(false);
    expect(next.listId).to.equal(fixture.backlog.id);
    expect(github.writeCalls().pop().fields).to.deep.equal({ state: 'open' });
  });

  it('카드가 계속 옮겨져 이슈 정보를 저장하지 못하면 넘기지 않고 던진다(주기 작업이 그 구간을 다시 받게)', async () => {
    const fixture = await createFixture();
    const card = await sync(fixture, await createCard(fixture, fixture.task));
    const remoteIssue = github.remoteChange(1, { state: 'closed', state_reason: 'completed' });
    // 이슈 정보를 저장하기 직전마다 사람이 카드를 옮긴다
    const { updateOne } = Card.qm;
    let isInBacklog = false;
    Card.qm.updateOne = async (criteria, values) => {
      if (typeof criteria === 'object' && criteria.listId && values.githubIssue) {
        isInBacklog = !isInBacklog;
        await updateOne(card.id, { listId: (isInBacklog ? fixture.backlog : fixture.task).id });
      }

      return updateOne(criteria, values);
    };

    let error;

    try {
      error = await sync(fixture, card, { remoteIssue }).catch((e) => e);
    } finally {
      Card.qm.updateOne = updateOne;
    }

    // 헬퍼가 던진 오류는 sails 가 감싸서 돌려준다
    expect(String(error && error.message)).to.include('저장하지 못함');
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

  it('작업 리스트를 거친 적 없는 백로그·완료 카드는 GitHub 에 표식 이슈를 묻지도 않는다', async () => {
    const fixture = await createFixture();
    const backlogCard = await createCard(fixture, fixture.backlog);
    const closedCard = await createCard(fixture, fixture.closed);

    await sync(fixture, backlogCard);
    await sync(fixture, closedCard);

    expect(github.methods()).to.not.include('listIssuesSince');
    expect(github.writes()).to.be.empty;
  });

  it('동기화가 멈춘 사이 작업 리스트를 거쳐 완료한 카드는 이슈를 만들고 닫는다', async () => {
    const fixture = await createFixture();
    const card = await moveLogged(
      await createCard(fixture, fixture.task),
      fixture.task,
      fixture.closed,
    );

    const synced = await sync(fixture, card);

    expect(synced.githubIssue).to.include({ number: 1, state: 'completed' });
    expect(github.writes().filter((method) => method === 'createIssue')).to.have.lengthOf(1);
  });

  it('이슈 생성 응답을 잃고 백로그로 이동해도 대기 중인 재시도가 표식 이슈를 복구한다', async () => {
    const fixture = await createFixture();
    const card = await createCard(fixture, fixture.task);
    const { createIssue } = github;
    github.createIssue = async (...args) => {
      await createIssue(...args);
      await moveLogged(card, fixture.task, fixture.backlog);
      throw Object.assign(new Error('생성 응답을 받지 못함'), { isNetworkError: true });
    };

    const [failure, synced] = await Promise.all([
      sync(fixture, card).catch((error) => error),
      sync(fixture, card),
    ]);

    expect(failure.message).to.include('생성 응답을 받지 못함');
    expect(synced.listId).to.equal(fixture.backlog.id);
    expect(synced.githubIssue).to.include({ number: 1, state: 'open' });
    expect(github.writes().filter((method) => method === 'createIssue')).to.have.lengthOf(1);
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

  it('내용 PATCH 가 GitHub 장애(5xx)로 실패해도 이미 알게 된 GitHub 닫힘은 반영한다(매 주기 막히지 않음)', async () => {
    const fixture = await createFixture();
    const card = await sync(fixture, await createCard(fixture, fixture.task));
    await Card.qm.updateOne(card.id, { name: '보내지 못한 새 이름' });
    const remoteIssue = github.remoteChange(1, { state: 'closed', state_reason: 'completed' });
    github.error = new GithubApiError({
      method: 'PATCH',
      path: '/repos/o/r/issues/1',
      status: 502,
      isRateLimited: false,
    });

    const synced = await sync(fixture, card, { remoteIssue }).catch((error) => error);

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
