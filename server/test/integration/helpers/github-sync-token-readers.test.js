/**
 * 토큰을 쓰는 곳(카드 훅·주기 작업)이 관리 화면에서 넣은 토큰(DB)도 재시작 없이 읽는지.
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
  let savedToken;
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
    savedToken = sails.config.custom.githubSyncToken;
    sails.config.custom.githubSyncToken = undefined;
    await Config.qm.updateOneMain({ githubSyncToken: null });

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
    sails.config.custom.githubSyncToken = savedToken;
    global.fetch = savedFetch;
    sails.helpers.githubSync.syncCard = savedSyncCard;
    sails.helpers.githubSync.syncBoard = savedSyncBoard;
    await Config.qm.updateOneMain({ githubSyncToken: null });
  });

  const storeToken = () =>
    Config.qm.updateOneMain({
      githubSyncToken: encrypt(TOKEN, sails.config.session.secret),
    });

  const scheduleAndSettle = async (card) => {
    sails.helpers.githubSync.scheduleCardSync.with({ cardId: card.id });
    await wait(SETTLE_MS);
  };

  it('카드 훅은 관리 화면에서 넣은 토큰만 있어도 동기화한다', async () => {
    const fixture = await createFixture({ user });
    const card = await createCard(fixture, fixture.task);
    await storeToken();

    await scheduleAndSettle(card);

    expect(syncCardCalls.map(({ cardId }) => cardId)).to.deep.equal([card.id]);
  });

  it('카드 훅은 토큰이 어디에도 없으면 동기화하지 않는다', async () => {
    const fixture = await createFixture({ user });
    const card = await createCard(fixture, fixture.task);

    await scheduleAndSettle(card);

    expect(syncCardCalls).to.deep.equal([]);
  });

  it('주기 작업은 관리 화면에서 넣은 토큰만 있어도 연결된 보드를 동기화한다', async () => {
    const fixture = await createFixture({ user });
    await storeToken();

    await sails.helpers.githubSync.syncAll();

    expect(syncBoardCalls.map(({ board }) => board.id)).to.include(fixture.board.id);
  });

  it('주기 작업은 토큰이 어디에도 없으면 아무 보드도 동기화하지 않는다', async () => {
    await createFixture({ user });

    await sails.helpers.githubSync.syncAll();

    expect(syncBoardCalls).to.deep.equal([]);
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
  const expectReadsCurrentToken = async (client, authorizations) => {
    await Config.qm.updateOneMain({
      githubSyncToken: encrypt(OTHER_TOKEN, sails.config.session.secret),
    });
    await client.getRepository('o/r');
    await Config.qm.updateOneMain({ githubSyncToken: null });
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

  it('주기 작업이 넘기는 클라이언트는 요청마다 지금 토큰을 읽는다(주기 도중 바꾸면 새 토큰, 지우면 보내지 않는다)', async () => {
    await createFixture({ user });
    await storeToken();
    const authorizations = interceptFetch();

    await sails.helpers.githubSync.syncAll();

    await expectReadsCurrentToken(syncBoardCalls[0].client, authorizations);
  });

  it('카드 훅이 넘기는 클라이언트는 요청마다 지금 토큰을 읽는다(기다리는 사이 바꾸면 새 토큰, 지우면 보내지 않는다)', async () => {
    const fixture = await createFixture({ user });
    const card = await createCard(fixture, fixture.task);
    await storeToken();
    const authorizations = interceptFetch();

    await scheduleAndSettle(card);

    await expectReadsCurrentToken(syncCardCalls[0].client, authorizations);
  });

  it('주기 작업은 보드 동기화가 토큰 지워짐으로 멈추면 남은 보드는 보지 않고 실패로 남기지 않는다', async () => {
    await createFixture({ user });
    await createFixture({ user });
    await storeToken();
    sails.helpers.githubSync.syncBoard = {
      with: async (inputs) => {
        syncBoardCalls.push(inputs);
        throw createTokenRemovedError('GET', '/repos/o/r');
      },
    };
    const errors = captureLog('error');

    try {
      await sails.helpers.githubSync.syncAll();
    } finally {
      errors.restore();
    }

    expect(syncBoardCalls).to.have.lengthOf(1);
    expect(errors.messages).to.deep.equal([]);
  });

  it('카드 훅은 토큰이 지워져 멈춘 것을 실패로 남기지 않는다', async () => {
    const fixture = await createFixture({ user });
    const card = await createCard(fixture, fixture.task);
    await storeToken();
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
