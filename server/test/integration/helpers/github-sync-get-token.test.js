/**
 * GitHub 동기화 토큰 읽기: 환경변수가 이기고, 없으면 관리 화면에서 넣어 DB 에 암호화해 둔 값을 푼다.
 * Postgres 테스트 DB 에서만 돈다(실행법은 helpers/github-sync-sync-card.test.js 머리말).
 */

const { expect } = require('chai');

const { encrypt } = require('../../../utils/secret-box');
const { skipUnlessPostgres } = require('../../fixtures/github-sync');

const TOKEN = 'github_pat_11AAAAAAA0abcdefghijklmnopqrstuvwxyz';

describe('helpers/github-sync/get-token', () => {
  let savedToken;

  before(skipUnlessPostgres);

  beforeEach(() => {
    savedToken = sails.config.custom.githubSyncToken;
    sails.config.custom.githubSyncToken = undefined;
  });

  afterEach(async () => {
    sails.config.custom.githubSyncToken = savedToken;
    await Config.qm.updateOneMain({ githubSyncToken: null });
  });

  const storeToken = (token, secret = sails.config.session.secret) =>
    Config.qm.updateOneMain({ githubSyncToken: encrypt(token, secret) });

  it('환경변수가 있으면 DB 값보다 먼저 쓴다', async () => {
    sails.config.custom.githubSyncToken = 'env-token';
    await storeToken(TOKEN);

    expect(await sails.helpers.githubSync.getToken()).to.equal('env-token');
  });

  it('환경변수가 없으면 DB 에 암호화해 둔 토큰을 푼다', async () => {
    await storeToken(TOKEN);

    expect(await sails.helpers.githubSync.getToken()).to.equal(TOKEN);
  });

  it('둘 다 없으면 null', async () => {
    expect(await sails.helpers.githubSync.getToken()).to.equal(null);
  });

  it('SECRET_KEY 가 바뀌어 풀 수 없으면 null 이고, 경고에 값을 남기지 않는다', async () => {
    await storeToken(TOKEN, 'other-secret');
    const warnings = [];
    const { warn } = sails.log;
    sails.log.warn = (...args) => warnings.push(args.join(' '));

    try {
      expect(await sails.helpers.githubSync.getToken()).to.equal(null);
    } finally {
      sails.log.warn = warn;
    }

    expect(warnings).to.have.lengthOf(1);
    expect(warnings[0]).to.not.include(TOKEN);
    expect(warnings[0]).to.not.include((await Config.qm.getOneMain()).githubSyncToken);
  });

  it('풀 수 없는 같은 값은 한 번만 경고한다(페이지 로드·카드 변경마다 쌓이지 않게)', async () => {
    await storeToken(TOKEN, 'other-secret');
    const warnings = [];
    const { warn } = sails.log;
    sails.log.warn = (...args) => warnings.push(args.join(' '));

    try {
      await sails.helpers.githubSync.getToken();
      await sails.helpers.githubSync.getToken();
      await sails.helpers.githubSync.getToken();
    } finally {
      sails.log.warn = warn;
    }

    expect(warnings).to.have.lengthOf(1);
  });
});
