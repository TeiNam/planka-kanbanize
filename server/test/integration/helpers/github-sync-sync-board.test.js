/**
 * helpers/github-sync/sync-board · sync-all 통합 테스트.
 * Postgres 테스트 DB 에서만 돈다(실행법은 github-sync-sync-card.test.js 머리말).
 */

const { expect } = require('chai');

const { GithubApiError } = require('../../../utils/github-client');
const {
  SINCE_OVERLAP_MS,
  buildContentHash,
  buildIssueBody,
} = require('../../../utils/github-sync');
const {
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

  beforeEach(() => {
    github = createFakeGithub();
  });

  const createFixture = (options) => createGithubFixture({ user, ...options });

  const syncBoard = (fixture) =>
    sails.helpers.githubSync.syncBoard.with({ board: fixture.board, client: github });

  const reloadBoard = (fixture) => Board.qm.getOneById(fixture.board.id);

  // 이슈가 이미 연결돼 있고 내용도 보낸 상태의 카드(생성·내용 PATCH 가 일어나지 않게)
  const createLinkedCard = async (fixture, list, values = {}) => {
    const issue = await github.createIssue('o/r', { title: '카드', body: '' });

    return createCard(fixture, list, {
      ...values,
      githubIssue: {
        repository: 'o/r',
        number: issue.number,
        state: 'open',
        pending: false,
        contentHash: buildContentHash({ name: values.name || '카드', description: null }),
        updatedAt: issue.updated_at,
      },
    });
  };

  it('since = 마지막 조회 − 5분, 성공하면 githubSyncedAt = 조회 시작 시각', async () => {
    const syncedAt = Date.now() - 10 * MINUTE_MS;
    const fixture = await createFixture({ syncedAt });
    const startedAt = Date.now();

    const result = await syncBoard(fixture);

    expect(result.isCompleted).to.equal(true);
    expect(github.calls[0]).to.deep.include({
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

    expect(github.calls[0].since).to.equal(
      new Date(new Date(fixture.board.githubLinkedAt).getTime() - SINCE_OVERLAP_MS).toISOString(),
    );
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
    expect(github.methods()).to.deep.equal(['listIssuesSince', 'updateIssue']);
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
    expect(github.methods()).to.deep.equal(['listIssuesSince', 'updateIssue', 'updateIssue']);
    expect((await reloadBoard(fixture)).githubSyncedAt).to.not.equal(null);
  });

  it('번호가 같은 이슈를 해당 카드에, 표식 이슈를 이슈 없는 카드에 넘긴다', async () => {
    const fixture = await createFixture();
    const linkedCard = await createLinkedCard(fixture, fixture.task);
    github.remoteChange(linkedCard.githubIssue.number, {
      state: 'closed',
      state_reason: 'completed',
    });
    const orphanCard = await createCard(fixture, fixture.task, { name: '고아' });
    const orphanIssue = await github.createIssue('o/r', {
      title: '고아',
      body: buildIssueBody({
        cardId: orphanCard.id,
        description: null,
        cardUrl: 'x',
        secret: sails.config.session.secret,
      }),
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

    expect(github.calls.filter(({ repository }) => repository === 'o/r')).to.deep.equal(
      github.calls.filter(({ method }) => method === 'listIssuesSince'),
    );
    expect((await reloadBoard(fixture)).githubSyncedAt).to.equal(null);
  });

  describe('sync-all', () => {
    let savedToken;

    beforeEach(() => {
      savedToken = sails.config.custom.githubSyncToken;
      sails.config.custom.githubSyncToken = undefined;
    });

    afterEach(() => {
      sails.config.custom.githubSyncToken = savedToken;
    });

    it('토큰이 없으면 아무 보드도 처리하지 않는다', async () => {
      const fixture = await createFixture();

      await sails.helpers.githubSync.syncAll();

      expect((await reloadBoard(fixture)).githubSyncedAt).to.equal(null);
    });
  });
});
