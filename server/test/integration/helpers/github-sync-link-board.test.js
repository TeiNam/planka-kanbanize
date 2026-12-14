/**
 * helpers/github-sync/link-board · unlink-board 통합 테스트.
 * Postgres 테스트 DB 에서만 돈다(실행법은 github-sync-sync-card.test.js 머리말).
 */

const { expect } = require('chai');

const { GithubApiError } = require('../../../utils/github-client');
const {
  createGithubUser,
  createFixture,
  createCard,
  skipUnlessPostgres,
} = require('../../fixtures/github-sync');

// getRepository 만 흉내 내는 가짜 클라이언트
const createRepositoryClient = (result) => {
  const calls = [];

  return {
    calls,
    async getRepository(fullName) {
      calls.push(fullName);

      if (result instanceof Error) {
        throw result;
      }

      return result;
    },
  };
};

const PRIVATE_REPOSITORY = {
  id: 99,
  full_name: 'TeiNam/Sync-Test',
  private: true,
  archived: false,
  has_issues: true,
};

describe('helpers/github-sync/link-board', () => {
  let user;
  let board;

  before(skipUnlessPostgres);

  before(async () => {
    user = await createGithubUser();
  });

  beforeEach(async () => {
    ({ board } = await createFixture({ user }));
    board = await Board.qm.updateOne(board.id, {
      githubRepository: null,
      githubLinkedAt: null,
      githubLinkedByUserId: null,
    });
  });

  const link = (client, inputs = {}) =>
    sails.helpers.githubSync.linkBoard.with({
      board,
      client,
      repository: 'teinam/sync-test',
      actorUser: user,
      ...inputs,
    });

  const exitOf = (promise) => promise.then(() => null).catch((error) => error.exit || error);

  it('형식이 틀리면 invalidRepository, GitHub를 부르지 않는다', async () => {
    const client = createRepositoryClient(PRIVATE_REPOSITORY);

    expect(await exitOf(link(client, { repository: 'not a repo' }))).to.equal('invalidRepository');
    expect(client.calls).to.have.lengthOf(0);
  });

  it('GitHub 404 → repositoryNotAccessible', async () => {
    const client = createRepositoryClient(
      new GithubApiError({ method: 'GET', path: '/repos/x/y', status: 404, isRateLimited: false }),
    );

    expect(await exitOf(link(client))).to.equal('repositoryNotAccessible');
  });

  it('has_issues false → issuesDisabled', async () => {
    const client = createRepositoryClient({ ...PRIVATE_REPOSITORY, has_issues: false });

    expect(await exitOf(link(client))).to.equal('issuesDisabled');
  });

  it('archive 된 저장소 → repositoryArchived(이슈를 만들 수 없다)', async () => {
    const client = createRepositoryClient({ ...PRIVATE_REPOSITORY, archived: true });

    expect(await exitOf(link(client))).to.equal('repositoryArchived');
  });

  it('연결하면 저장소 id·공개 동의 여부를 저장하고 이전 동기화 오류를 지운다', async () => {
    await Board.qm.updateOne(board.id, { githubSyncError: 'repositoryReplaced' });

    const linked = await link(createRepositoryClient(PRIVATE_REPOSITORY));

    expect(linked).to.include({
      githubRepositoryId: '99',
      githubPublicConfirmed: false,
      githubSyncError: null,
    });
  });

  it('공개 저장소 + 동의 없음 → publicRepositoryNotConfirmed, 동의하면 연결', async () => {
    const client = createRepositoryClient({ ...PRIVATE_REPOSITORY, private: false });

    expect(await exitOf(link(client))).to.equal('publicRepositoryNotConfirmed');
    expect((await Board.qm.getOneById(board.id)).githubRepository).to.equal(null);

    const linked = await link(client, { isPublicConfirmed: true });
    expect(linked.githubRepository).to.equal('TeiNam/Sync-Test');
    expect(linked.githubPublicConfirmed).to.equal(true);
  });

  it('비공개 저장소 → full_name 으로 저장, 연결 사용자·시각 저장, syncedAt null', async () => {
    const before = Date.now();

    const linked = await link(createRepositoryClient(PRIVATE_REPOSITORY), {
      repository: ' teinam/sync-test ',
    });

    expect(linked.githubRepository).to.equal('TeiNam/Sync-Test');
    expect(linked.githubLinkedByUserId).to.equal(user.id);
    expect(linked.githubLinkedAt.getTime()).to.be.within(before - 1000, Date.now());
    expect(linked.githubSyncedAt).to.equal(null);
  });

  it('해제 → 연결 필드 초기화, 카드 githubIssue 유지', async () => {
    const fixture = await createFixture({ user, repositoryId: '7', syncError: 'unauthorized' });
    const githubIssue = {
      repository: 'o/r',
      number: 3,
      state: 'open',
      pending: false,
      contentHash: null,
      updatedAt: new Date().toISOString(),
    };
    const card = await createCard(fixture, fixture.task, { githubIssue });

    const unlinked = await sails.helpers.githubSync.unlinkBoard.with({ board: fixture.board });

    expect(unlinked).to.include({
      githubRepository: null,
      githubLinkedAt: null,
      githubLinkedByUserId: null,
      githubSyncedAt: null,
      githubRepositoryId: null,
      githubPublicConfirmed: false,
      githubSyncError: null,
    });
    expect((await Card.qm.getOneById(card.id)).githubIssue).to.deep.equal(githubIssue);
  });
});
