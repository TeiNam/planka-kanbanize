/**
 * helpers/github-sync/sync-board · sync-all 통합 테스트.
 * Postgres 테스트 DB 에서만 돈다(실행법은 github-sync-sync-card.test.js 머리말).
 */

const { expect } = require('chai');

const { GithubApiError, createTokenRemovedError } = require('../../../utils/github-client');
const {
  SINCE_OVERLAP_MS,
  buildContentHash,
  buildIssueBody,
} = require('../../../utils/github-sync');
const {
  HOUR_MS,
  createFakeGithub,
  createGithubUser,
  createFixture: createGithubFixture,
  createCard,
  skipUnlessPostgres,
} = require('../../fixtures/github-sync');

const MINUTE_MS = 60 * 1000;

describe('helpers/github-sync/sync-board', () => {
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

  const syncBoard = (fixture) =>
    sails.helpers.githubSync.syncBoard.with({ board: fixture.board, client: github });

  const reloadBoard = (fixture) => Board.qm.getOneById(fixture.board.id);

  const listCall = () => github.calls.find(({ method }) => method === 'listIssuesSince');

  const signedBody = (cardId) =>
    buildIssueBody({
      cardId,
      description: null,
      cardUrl: 'x',
      secret: sails.config.session.secret,
    });

  // 이슈가 이미 연결돼 있고 내용도 보낸 상태의 카드(생성·내용 PATCH 가 일어나지 않게).
  // 지금 버전이 만든 링크라 가짜 GitHub 저장소(id 1)의 id 를 함께 갖는다.
  const createLinkedCard = async (fixture, list, values = {}) => {
    const issue = await github.createIssue('o/r', { title: '카드', body: '' });

    return createCard(fixture, list, {
      ...values,
      githubIssue: {
        repository: 'o/r',
        repositoryId: '1',
        number: issue.number,
        state: 'open',
        pending: false,
        contentHash: buildContentHash({ name: values.name || '카드', description: null }),
        updatedAt: issue.updated_at,
      },
    });
  };

  it('주기 동기화는 태스크에서만 이슈를 열고, 백로그에서 바로 완료·취소한 카드는 게시하지 않는다', async () => {
    const fixture = await createFixture();
    const backlogCards = await Promise.all(
      [1, 2, 3].map(() => createCard(fixture, fixture.backlog)),
    );
    const [candidate, completed, discarded] = backlogCards;

    await syncBoard(fixture);
    expect(github.writes()).to.be.empty;

    await Promise.all([
      Card.qm.updateOne(candidate.id, { listId: fixture.task.id }),
      Card.qm.updateOne(completed.id, { listId: fixture.closed.id }),
      Card.qm.updateOne(discarded.id, { listId: fixture.discard.id }),
    ]);
    const directTask = await createCard(fixture, fixture.task);

    await syncBoard({ board: await reloadBoard(fixture) });
    await syncBoard({ board: await reloadBoard(fixture) });

    const [task, closed, discard, direct] = await Promise.all(
      [...backlogCards, directTask].map(({ id }) => Card.qm.getOneById(id)),
    );
    expect(task.githubIssue).to.include({ state: 'open' });
    expect(direct.githubIssue).to.include({ state: 'open' });
    expect(task.githubIssue.number).to.not.equal(direct.githubIssue.number);
    expect(closed.githubIssue).to.equal(null);
    expect(discard.githubIssue).to.equal(null);
    expect(github.writes()).to.deep.equal(['createIssue', 'createIssue']);
  });

  it('주기 도중 관리자가 토큰을 지우면 남은 카드는 GitHub 에 쓰지 않고 조회 시각도 넘기지 않는다', async () => {
    const syncedAt = Date.now() - 10 * MINUTE_MS;
    const fixture = await createFixture({ syncedAt });
    const cards = [
      await createCard(fixture, fixture.task, { name: '첫 카드' }),
      await createCard(fixture, fixture.task, { name: '둘째 카드' }),
    ];
    const { createIssue } = github;
    // 첫 카드의 이슈를 만든 직후 관리자가 지운다
    github.createIssue = async (...args) => {
      github.createIssue = createIssue;
      const issue = await createIssue(...args);
      github.removeToken();
      return issue;
    };

    const result = await syncBoard(fixture);

    const synced = await Promise.all(cards.map(({ id }) => Card.qm.getOneById(id)));
    expect(result.isCompleted).to.equal(false);
    expect(github.methods().filter((method) => method === 'createIssue')).to.have.lengthOf(1);
    expect(synced.filter(({ githubIssue }) => !githubIssue)).to.have.lengthOf(1);
    expect((await reloadBoard(fixture)).githubSyncedAt.getTime()).to.equal(syncedAt);
  });

  it('카드 작업이 토큰 지워짐으로 멈추면 남은 카드는 하지 않고, 실패로 남기지 않으며, 조회 시각도 넘기지 않는다', async () => {
    const syncedAt = Date.now() - 10 * MINUTE_MS;
    const fixture = await createFixture({ syncedAt });
    await createCard(fixture, fixture.task, { name: '첫 카드' });
    await createCard(fixture, fixture.task, { name: '둘째 카드' });
    let attempts = 0;
    // 지웠다가 곧바로 새 토큰을 넣은 경우: 이 요청만 지워진 때에 걸린다
    github.createIssue = async () => {
      attempts += 1;
      throw createTokenRemovedError('POST', '/repos/o/r/issues');
    };
    const errors = [];
    const { error: logError } = sails.log;
    sails.log.error = (...args) => errors.push(args.join(' '));

    let result;

    try {
      result = await syncBoard(fixture);
    } finally {
      sails.log.error = logError;
    }

    expect(result.isCompleted).to.equal(false);
    expect(attempts).to.equal(1);
    expect(errors).to.deep.equal([]);
    expect((await reloadBoard(fixture)).githubSyncedAt.getTime()).to.equal(syncedAt);
  });

  it('since = 마지막 조회 − 5분, 성공하면 githubSyncedAt = 조회 시작 시각', async () => {
    const syncedAt = Date.now() - 10 * MINUTE_MS;
    const fixture = await createFixture({ syncedAt });
    const startedAt = Date.now();

    const result = await syncBoard(fixture);

    expect(result.isCompleted).to.equal(true);
    expect(listCall()).to.deep.include({
      method: 'listIssuesSince',
      repository: 'o/r',
      since: new Date(syncedAt - SINCE_OVERLAP_MS).toISOString(),
    });
    const board = await reloadBoard(fixture);
    expect(board.githubSyncedAt.getTime()).to.be.within(startedAt - 1000, Date.now());
  });

  it('처음 조회는 githubLinkedAt − 5분부터', async () => {
    const fixture = await createFixture();

    await syncBoard(fixture);

    expect(listCall().since).to.equal(
      new Date(new Date(fixture.board.githubLinkedAt).getTime() - SINCE_OVERLAP_MS).toISOString(),
    );
  });

  it('다시 연결한 뒤 첫 조회는 이름이 바뀐 같은 저장소(id 같음) 카드가 마지막으로 본 시각까지도 거슬러 본다', async () => {
    const fixture = await createFixture();
    const card = await createLinkedCard(fixture, fixture.task);
    const storedAt = new Date(Date.now() - 3 * HOUR_MS).toISOString();
    // 같은 저장소를 옛 이름으로 연결했던 다른 보드에서 옮겨 온 카드
    await Card.qm.updateOne(card.id, {
      githubIssue: { ...card.githubIssue, repository: 'o/renamed', updatedAt: storedAt },
    });
    github.remoteChange(
      card.githubIssue.number,
      { state: 'closed', state_reason: 'completed' },
      new Date(Date.now() - 2 * HOUR_MS).toISOString(),
    );

    await syncBoard(fixture);

    expect(listCall().since).to.equal(
      new Date(Date.parse(storedAt) - SINCE_OVERLAP_MS).toISOString(),
    );
    expect((await Card.qm.getOneById(card.id)).listId).to.equal(fixture.closed.id);
  });

  it('저장소 id 가 있는 보드는 오류만 바뀌어 저장할 때 조회 시각을 지우지 않는다', async () => {
    const syncedAt = Date.now() - 10 * MINUTE_MS;
    // 지난 주기에 연결 사용자 문제를 남겼고, 이번 주기에는 풀려 오류를 지운다
    const fixture = await createFixture({
      linkedAt: Date.now() - 3 * HOUR_MS,
      syncedAt,
      syncError: 'linkedUserUnavailable',
    });

    await syncBoard(fixture);

    expect((await reloadBoard(fixture)).githubSyncError).to.equal(null);
    expect(listCall().since).to.equal(new Date(syncedAt - SINCE_OVERLAP_MS).toISOString());
  });

  it('목록 조회가 실패하면 githubSyncedAt을 바꾸지 않는다', async () => {
    const fixture = await createFixture();
    github.listError = new Error('network');

    const error = await syncBoard(fixture).catch((e) => e);

    // sails 가 helper 안에서 던진 오류를 감싸므로 메시지로 확인한다
    expect(String(error && error.message)).to.include('network');
    expect((await reloadBoard(fixture)).githubSyncedAt).to.equal(null);
  });

  it('rate limit이 나면 남은 카드를 건너뛰고 githubSyncedAt을 바꾸지 않는다', async () => {
    const fixture = await createFixture();
    await createLinkedCard(fixture, fixture.discard);
    await createLinkedCard(fixture, fixture.discard);
    github.calls.length = 0;
    github.error = new GithubApiError({
      method: 'PATCH',
      path: '/repos/o/r/issues/1',
      status: 429,
      isRateLimited: true,
    });

    const result = await syncBoard(fixture);

    expect(result.isCompleted).to.equal(false);
    expect(github.writes()).to.deep.equal(['updateIssue']);
    expect((await reloadBoard(fixture)).githubSyncedAt).to.equal(null);
  });

  it('한 카드의 404는 다른 카드 처리와 githubSyncedAt 저장을 막지 않는다', async () => {
    const fixture = await createFixture();
    await createLinkedCard(fixture, fixture.discard);
    await createLinkedCard(fixture, fixture.discard);
    github.calls.length = 0;
    github.error = new GithubApiError({
      method: 'PATCH',
      path: '/repos/o/r/issues/1',
      status: 404,
      isRateLimited: false,
    });

    const result = await syncBoard(fixture);

    expect(result.isCompleted).to.equal(true);
    expect(github.writes()).to.deep.equal(['updateIssue', 'updateIssue']);
    expect((await reloadBoard(fixture)).githubSyncedAt).to.not.equal(null);
  });

  it('번호가 같은 이슈는 해당 카드에 넘기고, 이슈 없는 카드는 표식으로 찾아 묶는다', async () => {
    const fixture = await createFixture();
    const linkedCard = await createLinkedCard(fixture, fixture.task);
    github.remoteChange(linkedCard.githubIssue.number, {
      state: 'closed',
      state_reason: 'completed',
    });
    const orphanCard = await createCard(fixture, fixture.task, { name: '고아' });
    const orphanIssue = await github.createIssue('o/r', {
      title: '고아',
      body: signedBody(orphanCard.id),
    });
    github.calls.length = 0;

    await syncBoard(fixture);

    expect((await Card.qm.getOneById(linkedCard.id)).listId).to.equal(fixture.closed.id);
    expect((await Card.qm.getOneById(orphanCard.id)).githubIssue.number).to.equal(
      orphanIssue.number,
    );
    expect(github.methods()).to.not.include('createIssue');
  });

  it('주기 도중 연결이 해제되면(낡은 보드 스냅샷) 옛 저장소에 쓰지 않고 조회 시각도 저장하지 않는다', async () => {
    const fixture = await createFixture();
    await createCard(fixture, fixture.task);
    await Board.qm.updateOne(fixture.board.id, {
      githubRepository: null,
      githubLinkedAt: null,
      githubSyncedAt: null,
      githubLinkedByUserId: null,
    });

    const result = await syncBoard(fixture);

    expect(result.isCompleted).to.equal(false);
    expect(github.methods()).to.not.include('createIssue');
    expect((await reloadBoard(fixture)).githubSyncedAt).to.equal(null);
  });

  it('주기 도중 다른 저장소로 다시 연결되면 옛 저장소에 쓰지 않는다', async () => {
    const fixture = await createFixture();
    await createCard(fixture, fixture.task);
    await Board.qm.updateOne(fixture.board.id, { githubRepository: 'o/other' });

    await syncBoard(fixture);

    expect(github.writeCalls().filter(({ repository }) => repository === 'o/r')).to.deep.equal([]);
    expect((await reloadBoard(fixture)).githubSyncedAt).to.equal(null);
  });

  it('주기 도중 저장소가 공개로 바뀌면(공개 동의 없음) 그 뒤 카드는 게시하지 않는다', async () => {
    const fixture = await createFixture();
    await createCard(fixture, fixture.task, { description: '비공개 내용' });
    // 주기를 시작할 때는 비공개였다가 카드를 게시하기 직전에 공개로 바뀌었다
    const { getRepository } = github;
    let callCount = 0;
    github.getRepository = async (...args) => {
      callCount += 1;
      const repository = await getRepository(...args);
      return callCount === 1 ? repository : { ...repository, private: false };
    };

    await syncBoard(fixture);

    expect(github.writes()).to.deep.equal([]);
  });

  it('표식이 다른 이슈에 복사돼도 원본(먼저 만든) 이슈에 묶는다', async () => {
    const fixture = await createFixture();
    const card = await createCard(fixture, fixture.task);
    const original = await github.createIssue('o/r', { title: '카드', body: signedBody(card.id) });
    // 누군가 표식을 복사해 새 이슈를 만들고, 오래된 자기 이슈에도 붙였다
    const copy = await github.createIssue('o/r', { title: '복사', body: signedBody(card.id) });
    const old = await github.createIssue('o/r', { title: '옛 이슈', body: '' });
    github.remoteChange(old.number, {
      body: signedBody(card.id),
      created_at: new Date(Date.now() - 24 * HOUR_MS).toISOString(),
    });
    github.calls.length = 0;

    await syncBoard(fixture);

    expect((await Card.qm.getOneById(card.id)).githubIssue.number).to.equal(original.number);
    expect(copy.number).to.be.above(original.number);
    expect(github.writes()).to.not.include('createIssue');
  });

  it('이슈 없는 백로그 카드도 이번 조회 구간 밖의 원본 이슈를 복구한다(구간 안의 복사본에 묶지 않음)', async () => {
    const now = Date.now();
    const fixture = await createFixture({ linkedAt: now - 3 * HOUR_MS, syncedAt: now });
    // 모델의 beforeCreate 가 createdAt 을 지금으로 덮어써서, 만든 뒤 두 시간 전으로 바꾼다
    const { card } = await Card.qm.updateOne((await createCard(fixture, fixture.backlog)).id, {
      createdAt: new Date(now - 2 * HOUR_MS).toISOString(),
    });
    // 만들기 응답을 못 받은 원본은 한 시간 전에 마지막으로 바뀌어 이번 조회 구간(마지막 조회 − 5분) 밖이다
    const original = await github.createIssue('o/r', { title: '카드', body: signedBody(card.id) });
    github.remoteChange(
      original.number,
      { created_at: new Date(now - 2 * HOUR_MS + 1000).toISOString() },
      new Date(now - HOUR_MS).toISOString(),
    );
    // 누군가 표식을 복사해 방금 새 이슈를 만들었다
    const copy = await github.createIssue('o/r', { title: '복사', body: signedBody(card.id) });
    github.calls.length = 0;

    await syncBoard(fixture);

    expect((await Card.qm.getOneById(card.id)).githubIssue.number).to.equal(original.number);
    expect(copy.number).to.be.above(original.number);
    expect(github.writes()).to.not.include('createIssue');
  });

  it('이슈를 만들 권한이 없으면(403) 이번 주기 남은 카드는 만들려 하지 않는다(카드마다 표식 검색·생성을 되풀이하지 않게)', async () => {
    const fixture = await createFixture();
    await createCard(fixture, fixture.task);
    await createCard(fixture, fixture.task);
    github.createIssue = async (repository, { title, body }) => {
      github.calls.push({ method: 'createIssue', repository, title, body });
      throw new GithubApiError({
        method: 'POST',
        path: '/repos/o/r/issues',
        status: 403,
        isRateLimited: false,
      });
    };

    const result = await syncBoard(fixture);
    const count = (name) => github.methods().filter((method) => method === name).length;

    expect(count('createIssue')).to.equal(1);
    // 주기 목록 1번 + 첫 카드의 표식 검색 1번
    expect(count('listIssuesSince')).to.equal(2);
    expect(result.isCompleted).to.equal(true);
  });

  it('다시 연결한 뒤 첫 조회는 카드가 마지막으로 본 시각까지 거슬러 본다', async () => {
    const fixture = await createFixture();
    const card = await createLinkedCard(fixture, fixture.task);
    const storedAt = new Date(Date.now() - 3 * HOUR_MS).toISOString();
    await Card.qm.updateOne(card.id, { githubIssue: { ...card.githubIssue, updatedAt: storedAt } });
    // 연결이 끊겨 있던 동안(연결 시각보다 앞) GitHub 에서 닫혔다
    github.remoteChange(
      card.githubIssue.number,
      { state: 'closed', state_reason: 'completed' },
      new Date(Date.now() - 2 * HOUR_MS).toISOString(),
    );

    await syncBoard(fixture);

    expect(listCall().since).to.equal(
      new Date(Date.parse(storedAt) - SINCE_OVERLAP_MS).toISOString(),
    );
    expect((await Card.qm.getOneById(card.id)).listId).to.equal(fixture.closed.id);
  });

  it('목록이 페이지 상한에 걸리면 다음 주기는 이어 받을 시각부터 정확히 받는다(겹침을 또 빼면 같은 앞부분만 읽는다)', async () => {
    const fixture = await createFixture();
    const resumeSince = new Date(Date.now() - 30 * MINUTE_MS).toISOString();
    github.resumeSince = resumeSince;

    const result = await syncBoard(fixture);

    expect(result.isCompleted).to.equal(true);
    github.calls.length = 0;
    github.resumeSince = null;
    await sails.helpers.githubSync.syncBoard.with({
      board: await reloadBoard(fixture),
      client: github,
    });
    expect(listCall().since).to.equal(resumeSince);
  });

  it('목록을 다 받지 못한 주기에는 이번에 못 본 이슈에 상태를 보내지 않는다(그사이 GitHub 변경을 덮지 않게)', async () => {
    // 조회 시각이 이슈 갱신 시각보다 뒤라 이번 목록에 이 이슈가 없다
    const fixture = await createFixture({ syncedAt: Date.now() + HOUR_MS });
    await createLinkedCard(fixture, fixture.discard);
    github.calls.length = 0;
    github.resumeSince = new Date(Date.now() + HOUR_MS).toISOString();

    await syncBoard(fixture);

    expect(github.writes()).to.deep.equal([]);

    // 목록을 끝까지 받았으면(그사이 이 이슈가 안 바뀐 게 확실하다) 보낸다
    github.resumeSince = null;
    await sails.helpers.githubSync.syncBoard.with({
      board: await reloadBoard(fixture),
      client: github,
    });

    expect(github.writeCalls().map(({ fields }) => fields)).to.deep.equal([
      { state: 'closed', state_reason: 'not_planned' },
    ]);
  });

  it('네트워크 장애면 남은 카드를 건너뛰고 githubSyncedAt을 바꾸지 않는다', async () => {
    const fixture = await createFixture();
    await createLinkedCard(fixture, fixture.discard);
    await createLinkedCard(fixture, fixture.discard);
    github.calls.length = 0;
    github.error = Object.assign(
      new Error('GitHub API PATCH /repos/o/r/issues/1 failed: ETIMEDOUT'),
      {
        isNetworkError: true,
      },
    );

    const result = await syncBoard(fixture);

    expect(result.isCompleted).to.equal(false);
    expect(github.writes()).to.deep.equal(['updateIssue']);
    expect((await reloadBoard(fixture)).githubSyncedAt).to.equal(null);
  });

  it('맞출 일이 없는 카드는 카드 동기화를 부르지 않는다', async () => {
    const fixture = await createFixture();
    await createLinkedCard(fixture, fixture.task);
    const discarded = await createLinkedCard(fixture, fixture.discard);
    const syncedCardIds = [];
    const { syncCard } = sails.helpers.githubSync;
    sails.helpers.githubSync.syncCard = {
      with: async ({ cardId }) => {
        syncedCardIds.push(cardId);
      },
    };

    try {
      await syncBoard(fixture);
    } finally {
      sails.helpers.githubSync.syncCard = syncCard;
    }

    expect(syncedCardIds).to.deep.equal([discarded.id]);
  });

  describe('저장소 상태 확인', () => {
    it('저장소 id 가 비어 있으면(이전 버전 연결) 채우고 그 주기에 카드도 맞춘다', async () => {
      const fixture = await createFixture({ repositoryId: null });
      const card = await createCard(fixture, fixture.task);

      await syncBoard(fixture);

      const board = await reloadBoard(fixture);
      expect(board.githubRepositoryId).to.equal('1');
      expect(board.githubSyncError).to.equal(null);
      expect((await Card.qm.getOneById(card.id)).githubIssue).to.include({
        number: 1,
        repositoryId: '1',
      });
    });

    it('저장소 이름을 바꿔 새 이름으로 다시 연결하면 바뀐 게 없는 카드의 링크 이름도 고친다', async () => {
      const fixture = await createFixture();
      const card = await createLinkedCard(fixture, fixture.task);
      github.repository = { ...github.repository, full_name: 'o/renamed' };
      const relinked = await Board.qm.updateOne(fixture.board.id, {
        githubRepository: 'o/renamed',
      });

      await syncBoard({ ...fixture, board: relinked });

      expect((await Card.qm.getOneById(card.id)).githubIssue.repository).to.equal('o/renamed');
      expect(github.writes()).to.deep.equal(['createIssue']);
    });

    it('저장소 id 를 채운 그 주기에는 채운 id 로 카드를 고른다(이름이 다른 같은 저장소 카드의 GitHub 변경도 받는다)', async () => {
      const fixture = await createFixture({ repositoryId: null });
      // 같은 저장소(id 1)를 새 이름으로 연결한 다른 보드에서 옮겨 온 카드
      const card = await createLinkedCard(fixture, fixture.task);
      await Card.qm.updateOne(card.id, {
        githubIssue: { ...card.githubIssue, repository: 'o/renamed' },
      });
      github.remoteChange(card.githubIssue.number, { state: 'closed', state_reason: 'completed' });

      await syncBoard(fixture);

      const synced = await Card.qm.getOneById(card.id);
      expect(synced.listId).to.equal(fixture.closed.id);
      expect(synced.githubIssue.repository).to.equal('o/r');
    });

    it('저장소 id 를 채울 때 이미 넘어간 조회 시각은 버리고 처음 조회처럼 거슬러 본다(그동안 못 고른 카드의 지난 변경도 받는다)', async () => {
      const now = Date.now();
      // 이전 버전이 id 없이 조회 시각만 넘겨 둔 보드
      const fixture = await createFixture({
        repositoryId: null,
        linkedAt: now - 3 * HOUR_MS,
        syncedAt: now - MINUTE_MS,
      });
      const issue = await github.createIssue('o/r', { title: '카드', body: '' });
      // 같은 저장소(id 1)를 새 이름으로 연결한 다른 보드에서 옮겨 온 카드라 이름으로는 고르지 못했다
      const card = await createCard(fixture, fixture.task, {
        githubIssue: {
          repository: 'o/renamed',
          repositoryId: '1',
          number: issue.number,
          state: 'open',
          pending: false,
          contentHash: buildContentHash({ name: '카드', description: null }),
          updatedAt: new Date(now - 2 * HOUR_MS).toISOString(),
        },
      });
      github.remoteChange(
        issue.number,
        { state: 'closed', state_reason: 'completed' },
        new Date(now - HOUR_MS).toISOString(),
      );

      await syncBoard(fixture);

      expect((await Card.qm.getOneById(card.id)).listId).to.equal(fixture.closed.id);
    });

    it('저장소 id 를 채우지 못하면(GitHub 응답에 정수 id 가 없음) 조회 시각을 넘기지 않는다(받은 변경을 버리지 않게)', async () => {
      const fixture = await createFixture({ repositoryId: null });
      github.repository = { ...github.repository, id: '1' };
      const card = await createLinkedCard(fixture, fixture.task);
      github.remoteChange(card.githubIssue.number, { state: 'closed', state_reason: 'completed' });

      const result = await syncBoard(fixture);

      expect(result.isCompleted).to.equal(false);
      expect((await reloadBoard(fixture)).githubSyncedAt).to.equal(null);
    });

    it('토큰이 거절되면(401) unauthorized 를 남기고 아무것도 받거나 쓰지 않는다', async () => {
      const fixture = await createFixture({ repositoryId: '1' });
      await createCard(fixture, fixture.task);
      github.repositoryError = new GithubApiError({
        method: 'GET',
        path: '/repos/o/r',
        status: 401,
        isRateLimited: false,
      });

      const result = await syncBoard(fixture);

      expect(result.isCompleted).to.equal(false);
      expect(github.methods()).to.deep.equal(['getRepository']);
      const board = await reloadBoard(fixture);
      expect(board.githubSyncError).to.equal('unauthorized');
      expect(board.githubSyncedAt).to.equal(null);
    });

    it('404 면 repositoryNotAccessible', async () => {
      const fixture = await createFixture({ repositoryId: '1' });
      github.repositoryError = new GithubApiError({
        method: 'GET',
        path: '/repos/o/r',
        status: 404,
        isRateLimited: false,
      });

      await syncBoard(fixture);

      expect((await reloadBoard(fixture)).githubSyncError).to.equal('repositoryNotAccessible');
    });

    it('일시적인 5xx 는 오류로 남기지 않고 이번 주기만 접는다(다음 주기에 다시 본다)', async () => {
      const fixture = await createFixture({ repositoryId: '1' });
      github.repositoryError = new GithubApiError({
        method: 'GET',
        path: '/repos/o/r',
        status: 502,
        isRateLimited: false,
      });

      const error = await syncBoard(fixture).catch((e) => e);

      expect(String(error && error.message)).to.include('502');
      const board = await reloadBoard(fixture);
      expect(board.githubSyncError).to.equal(null);
      expect(board.githubSyncedAt).to.equal(null);
    });

    it('저장소를 확인하는 사이 같은 이름으로 다시 연결되면(공개 동의) 옛 판정을 새 연결에 남기지 않는다', async () => {
      const fixture = await createFixture({ repositoryId: '1' });
      github.repository = { ...github.repository, private: false };
      const { getRepository } = github;
      github.getRepository = async (...args) => {
        // 관리자가 공개 게시에 동의하고 같은 저장소로 다시 연결했다
        await Board.qm.updateOne(fixture.board.id, {
          githubPublicConfirmed: true,
          githubLinkedAt: new Date(Date.now() + 1000).toISOString(),
          githubSyncedAt: null,
          githubSyncError: null,
        });
        return getRepository(...args);
      };

      const result = await syncBoard(fixture);

      expect(result.isCompleted).to.equal(false);
      expect((await reloadBoard(fixture)).githubSyncError).to.equal(null);
    });

    it('이름은 같지만 다른 저장소면(이름 재사용) repositoryReplaced 로 멈춘다', async () => {
      const fixture = await createFixture({ repositoryId: '1' });
      await createLinkedCard(fixture, fixture.discard);
      github.calls.length = 0;
      github.repository = { ...github.repository, id: 2 };

      const result = await syncBoard(fixture);

      expect(result.isCompleted).to.equal(false);
      expect(github.writes()).to.deep.equal([]);
      expect((await reloadBoard(fixture)).githubSyncError).to.equal('repositoryReplaced');
    });

    it('연결 뒤 공개로 바뀌었고 공개 동의가 없으면 게시하지 않는다', async () => {
      const fixture = await createFixture({ repositoryId: '1' });
      await createCard(fixture, fixture.task, { description: '비공개 내용' });
      github.repository = { ...github.repository, private: false };

      await syncBoard(fixture);

      expect(github.writes()).to.deep.equal([]);
      expect((await reloadBoard(fixture)).githubSyncError).to.equal('publicRepositoryNotConfirmed');
    });

    it('연결한 사용자가 없으면 linkedUserUnavailable 을 남기되 GitHub 로 보내는 건 계속한다', async () => {
      const fixture = await createFixture({ repositoryId: '1' });
      await createCard(fixture, fixture.task);
      const board = await Board.qm.updateOne(fixture.board.id, { githubLinkedByUserId: null });

      const result = await sails.helpers.githubSync.syncBoard.with({ board, client: github });

      expect(result.isCompleted).to.equal(true);
      expect(github.writes()).to.deep.equal(['createIssue']);
      expect((await reloadBoard(fixture)).githubSyncError).to.equal('linkedUserUnavailable');
    });

    it('문제가 풀리면 오류를 지우고 보드에 알린다', async () => {
      const fixture = await createFixture({ repositoryId: '1', syncError: 'unauthorized' });
      const broadcasts = [];
      const { broadcast } = sails.sockets;
      sails.sockets.broadcast = (room, event, data) => broadcasts.push({ room, event, data });

      try {
        await syncBoard(fixture);
      } finally {
        sails.sockets.broadcast = broadcast;
      }

      expect((await reloadBoard(fixture)).githubSyncError).to.equal(null);
      expect(
        broadcasts.some(
          ({ room, event, data }) =>
            room === `board:${fixture.board.id}` &&
            event === 'boardUpdate' &&
            data.item.githubSyncError === null,
        ),
      ).to.equal(true);
    });
  });

  describe('sync-all', () => {
    let savedSyncBoard;
    let syncedBoardIds;

    // 다른 테스트가 남긴 연결된 보드도 함께 돌므로 실제 동기화(GitHub 호출) 대신 어떤 보드를 돌았는지만 기록한다
    beforeEach(() => {
      syncedBoardIds = [];
      savedSyncBoard = sails.helpers.githubSync.syncBoard;
      sails.helpers.githubSync.syncBoard = {
        with: async ({ board }) => {
          syncedBoardIds.push(board.id);
        },
      };
    });

    afterEach(() => {
      sails.helpers.githubSync.syncBoard = savedSyncBoard;
    });

    it('프로젝트에 토큰이 없으면 그 보드를 처리하지 않는다', async () => {
      const fixture = await createFixture({ token: null });
      const withToken = await createFixture();

      await sails.helpers.githubSync.syncAll();

      expect(syncedBoardIds).to.not.include(fixture.board.id);
      expect(syncedBoardIds).to.include(withToken.board.id);
    });
  });
});
