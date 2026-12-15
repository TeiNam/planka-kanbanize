/**
 * 토큰을 쓰는 곳(카드 훅·주기 작업)이 보드가 속한 프로젝트의 토큰(DB)을 재시작 없이 읽는지.
 * 실제 동기화(syncCard·syncBoard)는 기록만 하는 가짜로 바꿔 GitHub 를 부르지 않는다.
 * Postgres 테스트 DB 에서만 돈다(실행법은 helpers/github-sync-sync-card.test.js 머리말).
 */

const { expect } = require('chai');

const { createTokenRemovedError } = require('../../../utils/github-client');
const { encrypt } = require('../../../utils/secret-box');
const {
  createGithubUser,
  createFixture,
  createCard,
  skipUnlessPostgres,
} = require('../../fixtures/github-sync');

const TOKEN = 'github_pat_11AAAAAAA0abcdefghijklmnopqrstuvwxyz';
const OTHER_TOKEN = 'github_pat_11BBBBBBB0abcdefghijklmnopqrstuvwxyz';
// 훅은 요청 흐름 밖(setImmediate)에서 DB 를 몇 번 읽고 끝난다. 부르지 않았는지 볼 때 이만큼 기다린다.
const SETTLE_MS = 300;

const wait = (ms) =>
  new Promise((resolve) => {
    setTimeout(resolve, ms);
  });

describe('github-sync 토큰을 쓰는 곳', () => {
  let user;
  let savedSyncCard;
  let savedSyncBoard;
  let savedFetch;
  let syncCardCalls;
  let syncBoardCalls;

  before(skipUnlessPostgres);

  before(async () => {
    user = await createGithubUser();
  });

  beforeEach(async () => {
    savedFetch = global.fetch;
    syncCardCalls = [];
    syncBoardCalls = [];
    savedSyncCard = sails.helpers.githubSync.syncCard;
    savedSyncBoard = sails.helpers.githubSync.syncBoard;
    sails.helpers.githubSync.syncCard = {
      with: async (inputs) => {
        syncCardCalls.push(inputs);
      },
    };
    sails.helpers.githubSync.syncBoard = {
      with: async (inputs) => {
        syncBoardCalls.push(inputs);
      },
    };
  });

  afterEach(async () => {
    global.fetch = savedFetch;
    sails.helpers.githubSync.syncCard = savedSyncCard;
    sails.helpers.githubSync.syncBoard = savedSyncBoard;
  });

  const storeToken = (project, token = TOKEN) =>
    ProjectGithubSyncToken.qm.upsertOne(project.id, encrypt(token, sails.config.session.secret));

  const clearToken = (project) => ProjectGithubSyncToken.qm.deleteOneByProjectId(project.id);

  const scheduleAndSettle = async (card) => {
    sails.helpers.githubSync.scheduleCardSync.with({ cardId: card.id });
    await wait(SETTLE_MS);
  };

  // 다른 테스트가 남긴 연결된 보드도 함께 돌므로 이 테스트의 보드만 본다
  const syncedBoardIds = () => syncBoardCalls.map(({ board }) => board.id);

  // 같은 프로젝트에 연결된 보드를 하나 더 둔다
  const createSiblingBoard = (fixture) =>
    Board.create({
      projectId: fixture.project.id,
      position: 131072,
      name: 'Sibling',
      githubRepository: 'o/r2',
      githubLinkedAt: new Date().toISOString(),
      githubLinkedByUserId: user.id,
      githubRepositoryId: '2',
    }).fetch();

  it('카드 훅은 보드 프로젝트의 토큰으로 동기화한다', async () => {
    const fixture = await createFixture({ user, token: null });
    const card = await createCard(fixture, fixture.task);
    await storeToken(fixture.project);

    await scheduleAndSettle(card);

    expect(syncCardCalls.map(({ cardId }) => cardId)).to.deep.equal([card.id]);
  });

  it('카드 훅은 보드 프로젝트에 토큰이 없으면 동기화하지 않는다', async () => {
    const fixture = await createFixture({ user, token: null });
    const card = await createCard(fixture, fixture.task);

    await scheduleAndSettle(card);

    expect(syncCardCalls).to.deep.equal([]);
  });

  it('주기 작업은 토큰이 있는 프로젝트의 연결된 보드를 동기화한다', async () => {
    const fixture = await createFixture({ user, token: null });
    await storeToken(fixture.project);

    await sails.helpers.githubSync.syncAll();

    expect(syncedBoardIds()).to.include(fixture.board.id);
  });

  it('주기 작업은 토큰 없는 프로젝트의 보드를 건너뛴다', async () => {
    const fixture = await createFixture({ user, token: null });

    await sails.helpers.githubSync.syncAll();

    expect(syncedBoardIds()).to.not.include(fixture.board.id);
  });

  // 클라이언트는 만들 때의 전역 fetch 를 쓰므로 만들기 전에 가로챈다. 토큰이 담긴 헤더는 비교만 한다.
  const interceptFetch = () => {
    const authorizations = [];
    global.fetch = async (url, init) => {
      authorizations.push(init.headers.Authorization);
      return new Response(JSON.stringify({ id: 1 }), {
        status: 200,
        headers: { 'Content-Type': 'application/json' },
      });
    };
    return authorizations;
  };

  // 넘겨받은 클라이언트가 요청마다 지금 토큰을 읽는지: 바꾸면 새 토큰으로 보내고, 지우면 보내지 않는다
  const expectReadsCurrentToken = async (project, client, authorizations) => {
    await storeToken(project, OTHER_TOKEN);
    await client.getRepository('o/r');
    await clearToken(project);
    const error = await client.getRepository('o/r').catch((e) => e);

    expect(authorizations).to.deep.equal([`Bearer ${OTHER_TOKEN}`]);
    expect(error.isTokenRemoved).to.equal(true);
  };

  const captureLog = (level) => {
    const messages = [];
    const original = sails.log[level];
    sails.log[level] = (...args) => messages.push(args.join(' '));
    return {
      messages,
      restore: () => {
        sails.log[level] = original;
      },
    };
  };

  it('주기 작업이 넘기는 클라이언트는 요청마다 그 프로젝트의 지금 토큰을 읽는다(주기 도중 바꾸면 새 토큰, 지우면 보내지 않는다)', async () => {
    const fixture = await createFixture({ user, token: null });
    await storeToken(fixture.project);
    const authorizations = interceptFetch();

    await sails.helpers.githubSync.syncAll();
    const call = syncBoardCalls.find(({ board }) => board.id === fixture.board.id);

    await expectReadsCurrentToken(fixture.project, call.client, authorizations);
  });

  it('주기 작업은 두 프로젝트 보드를 각자 토큰으로 보낸다', async () => {
    const first = await createFixture({ user, token: null });
    const second = await createFixture({ user, token: null });
    await storeToken(first.project, TOKEN);
    await storeToken(second.project, OTHER_TOKEN);
    const authorizations = interceptFetch();

    await sails.helpers.githubSync.syncAll();
    const clientOf = (fixture) =>
      syncBoardCalls.find(({ board }) => board.id === fixture.board.id).client;
    await clientOf(first).getRepository('o/r');
    await clientOf(second).getRepository('o/r');

    expect(authorizations).to.deep.equal([`Bearer ${TOKEN}`, `Bearer ${OTHER_TOKEN}`]);
  });

  it('카드 훅이 넘기는 클라이언트는 요청마다 지금 토큰을 읽는다(기다리는 사이 바꾸면 새 토큰, 지우면 보내지 않는다)', async () => {
    const fixture = await createFixture({ user, token: null });
    const card = await createCard(fixture, fixture.task);
    await storeToken(fixture.project);
    const authorizations = interceptFetch();

    await scheduleAndSettle(card);

    await expectReadsCurrentToken(fixture.project, syncCardCalls[0].client, authorizations);
  });

  it('한 프로젝트의 토큰이 지워져 멈추면 그 프로젝트의 남은 보드만 접고 다른 프로젝트 보드는 동기화한다', async () => {
    const removed = await createFixture({ user, token: null });
    const siblingBoard = await createSiblingBoard(removed);
    const other = await createFixture({ user, token: null });
    await storeToken(removed.project);
    await storeToken(other.project);
    sails.helpers.githubSync.syncBoard = {
      with: async (inputs) => {
        syncBoardCalls.push(inputs);
        if (inputs.board.projectId === removed.project.id) {
          throw createTokenRemovedError('GET', '/repos/o/r');
        }
      },
    };
    const errors = captureLog('error');

    try {
      await sails.helpers.githubSync.syncAll();
    } finally {
      errors.restore();
    }

    const removedProjectCalls = syncBoardCalls.filter(
      ({ board }) => board.projectId === removed.project.id,
    );
    expect(removedProjectCalls).to.have.lengthOf(1);
    expect(syncedBoardIds()).to.include(other.board.id);
    expect([removed.board.id, siblingBoard.id]).to.include(removedProjectCalls[0].board.id);
    expect(errors.messages).to.deep.equal([]);
  });

  it('카드 훅은 토큰이 지워져 멈춘 것을 실패로 남기지 않는다', async () => {
    const fixture = await createFixture({ user, token: null });
    const card = await createCard(fixture, fixture.task);
    await storeToken(fixture.project);
    sails.helpers.githubSync.syncCard = {
      with: async () => {
        throw createTokenRemovedError('POST', '/repos/o/r/issues');
      },
    };
    const errors = captureLog('error');

    try {
      await scheduleAndSettle(card);
    } finally {
      errors.restore();
    }

    expect(errors.messages.filter((message) => message.includes(card.id))).to.deep.equal([]);
  });
});
