/**
 * 토큰을 쓰는 곳(카드 훅·주기 작업)이 관리 화면에서 넣은 토큰(DB)도 재시작 없이 읽는지.
 * 실제 동기화(syncCard·syncBoard)는 기록만 하는 가짜로 바꿔 GitHub 를 부르지 않는다.
 * Postgres 테스트 DB 에서만 돈다(실행법은 helpers/github-sync-sync-card.test.js 머리말).
 */

const { expect } = require('chai');

const { encrypt } = require('../../../utils/secret-box');
const {
  createGithubUser,
  createFixture,
  createCard,
  skipUnlessPostgres,
} = require('../../fixtures/github-sync');

const TOKEN = 'github_pat_11AAAAAAA0abcdefghijklmnopqrstuvwxyz';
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
});
