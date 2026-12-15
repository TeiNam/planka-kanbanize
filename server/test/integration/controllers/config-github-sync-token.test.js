/**
 * 관리 화면에서 넣는 GitHub 동기화 토큰(PATCH·GET /api/config, GET /api/bootstrap) 통합 테스트.
 * Postgres 테스트 DB 에서만 돈다(실행법은 helpers/github-sync-sync-card.test.js 머리말).
 * 실제 GitHub 는 부르지 않는다: 토큰 확인(GET /rate_limit)은 전역 fetch 를 바꿔 흉내 낸다.
 */

const request = require('supertest');
const { expect } = require('chai');

const { decrypt, encrypt } = require('../../../utils/secret-box');
const { createApiKeyUser, skipUnlessPostgres } = require('../../fixtures/github-sync');

const TOKEN = 'github_pat_11AAAAAAA0abcdefghijklmnopqrstuvwxyz';
const OTHER_TOKEN = 'ghp_0123456789abcdefghijklmnopqrstuvwxyzAB';
const ENV_TOKEN = 'ghp_environmenttoken0123456789abcdefABCD';
const GITHUB_API_URL = 'https://api.github.com/';

describe('controllers/config github sync token', () => {
  let admin;
  let member;
  let savedToken;
  let savedFetch;
  let savedBroadcast;
  let githubCalls;
  let broadcasts;

  before(skipUnlessPostgres);

  before(async () => {
    admin = await createApiKeyUser('config-token-admin', User.Roles.ADMIN);
    member = await createApiKeyUser('config-token-member');
  });

  // GitHub 응답만 흉내 내고 나머지(웹훅 등)는 원래 fetch 로 보낸다. 토큰이 담긴 헤더는 기록하지 않는다.
  const respondWith = (status) => {
    global.fetch = async (url, options) => {
      if (!String(url).startsWith(GITHUB_API_URL)) {
        return savedFetch(url, options);
      }

      githubCalls.push(String(url));
      return new Response(JSON.stringify({ resources: {} }), {
        status,
        headers: { 'Content-Type': 'application/json' },
      });
    };
  };

  beforeEach(async () => {
    savedToken = sails.config.custom.githubSyncToken;
    sails.config.custom.githubSyncToken = undefined;
    await Config.qm.updateOneMain({ githubSyncToken: null });

    githubCalls = [];
    savedFetch = global.fetch;
    respondWith(200);

    broadcasts = [];
    savedBroadcast = sails.sockets.broadcast;
    sails.sockets.broadcast = (room, event, data) => {
      broadcasts.push({ room, event, data });
    };
  });

  afterEach(async () => {
    sails.config.custom.githubSyncToken = savedToken;
    global.fetch = savedFetch;
    sails.sockets.broadcast = savedBroadcast;
    await Config.qm.updateOneMain({ githubSyncToken: null });
  });

  const getConfig = ({ apiKey }) =>
    request(sails.hooks.http.app).get('/api/config').set('X-Api-Key', apiKey);

  const getBootstrap = ({ apiKey }) =>
    request(sails.hooks.http.app).get('/api/bootstrap').set('X-Api-Key', apiKey);

  const patchConfig = ({ apiKey }, body) =>
    request(sails.hooks.http.app).patch('/api/config').set('X-Api-Key', apiKey).send(body);

  const readStoredToken = async () => (await Config.qm.getOneMain()).githubSyncToken;

  const bootstrapUpdates = () => broadcasts.filter(({ event }) => event === 'bootstrapUpdate');

  it('넣은 토큰은 GitHub 에 확인한 뒤 암호화해 저장하고, 응답에는 설정 여부만 보인다', async () => {
    const response = await patchConfig(admin, { githubSyncToken: TOKEN });
    const storedToken = await readStoredToken();

    expect(response.status).to.equal(200);
    expect(response.body.item).to.include({
      isGithubSyncTokenSet: true,
      isGithubSyncTokenFromEnvironment: false,
      isGithubSyncTokenStored: true,
    });
    expect(response.body.item).to.not.have.property('githubSyncToken');
    expect(JSON.stringify(response.body)).to.not.include(TOKEN);
    expect(githubCalls).to.deep.equal([`${GITHUB_API_URL}rate_limit`]);
    expect(storedToken).to.not.include(TOKEN);
    expect(decrypt(storedToken, sails.config.session.secret)).to.equal(TOKEN);
  });

  it('조회 응답·소켓 알림에는 토큰이 평문으로도 암호문으로도 없다', async () => {
    await patchConfig(admin, { githubSyncToken: TOKEN });
    const storedToken = await readStoredToken();
    const response = await getConfig(admin);
    const everything = JSON.stringify([response.body, broadcasts]);

    expect(response.body.item).to.include({ isGithubSyncTokenSet: true });
    expect(response.body.item).to.not.have.property('githubSyncToken');
    expect(everything).to.not.include(TOKEN);
    expect(everything).to.not.include(storedToken);
  });

  it('저장한 토큰으로 바로 동기화가 켜지고(bootstrap), 토큰을 바꿀 때마다 지금 켜짐·꺼짐을 모든 사용자에게 알린다', async () => {
    expect((await getBootstrap(member)).body.item.isGithubSyncEnabled).to.equal(false);

    await patchConfig(admin, { githubSyncToken: TOKEN });
    const enabled = bootstrapUpdates();
    const bootstrap = (await getBootstrap(member)).body.item;
    broadcasts = [];
    await patchConfig(admin, { githubSyncToken: OTHER_TOKEN });
    const replaced = bootstrapUpdates();
    broadcasts = [];
    await patchConfig(admin, { githubSyncToken: null });
    const disabled = bootstrapUpdates();

    expect(bootstrap.isGithubSyncEnabled).to.equal(true);
    expect(enabled.map(({ room }) => room)).to.include(`user:${member.user.id}`);
    expect(enabled.map(({ data }) => data.item)).to.deep.include({ isGithubSyncEnabled: true });
    expect(enabled.every(({ data }) => data.item.isGithubSyncEnabled === true)).to.equal(true);
    expect(replaced.map(({ room }) => room)).to.include(`user:${member.user.id}`);
    expect(replaced.every(({ data }) => data.item.isGithubSyncEnabled === true)).to.equal(true);
    expect(disabled.map(({ room }) => room)).to.include(`user:${member.user.id}`);
    expect(disabled.every(({ data }) => data.item.isGithubSyncEnabled === false)).to.equal(true);
  });

  it('GitHub 가 거절한 토큰(401)은 저장하지 않는다', async () => {
    respondWith(401);

    const response = await patchConfig(admin, { githubSyncToken: TOKEN });

    expect(response.status).to.equal(422);
    expect(response.body.message).to.equal('GitHub token rejected');
    expect(await readStoredToken()).to.equal(null);
    expect(bootstrapUpdates()).to.have.lengthOf(0);
  });

  it('GitHub 장애(5xx)로 확인하지 못하면 저장하지 않는다', async () => {
    respondWith(503);

    const response = await patchConfig(admin, { githubSyncToken: TOKEN });

    expect(response.status).to.equal(422);
    expect(response.body.message).to.equal('GitHub unavailable');
    expect(await readStoredToken()).to.equal(null);
  });

  it('토큰 모양이 아니면 GitHub 를 부르기 전에 거절하고, 넣은 값을 응답에 되돌리지 않는다', async () => {
    const invalidToken = 'not a token 0123456789abcdef';

    const response = await patchConfig(admin, { githubSyncToken: invalidToken });

    expect(response.status).to.equal(422);
    expect(response.body.message).to.equal('Invalid GitHub token');
    expect(JSON.stringify(response.body)).to.not.include(invalidToken);
    expect(githubCalls).to.deep.equal([]);
    expect(await readStoredToken()).to.equal(null);
  });

  it('환경변수로 토큰을 정했으면 화면에서 바꾸지 못하고, 환경변수 값도 보이지 않는다', async () => {
    sails.config.custom.githubSyncToken = ENV_TOKEN;

    const replaced = await patchConfig(admin, { githubSyncToken: TOKEN });
    const shown = await getConfig(admin);

    expect(replaced.status).to.equal(409);
    expect(replaced.body.message).to.equal('GitHub token set by environment');
    expect(githubCalls).to.deep.equal([]);
    expect(await readStoredToken()).to.equal(null);
    expect(shown.body.item).to.include({
      isGithubSyncTokenSet: true,
      isGithubSyncTokenFromEnvironment: true,
      isGithubSyncTokenStored: false,
    });
    expect(JSON.stringify(shown.body)).to.not.include(ENV_TOKEN);
  });

  it('환경변수가 있어도 화면에서 저장해 둔 토큰은 있다고 알리고 지울 수 있다(환경변수를 빼면 되살아나지 않게)', async () => {
    await Config.qm.updateOneMain({
      githubSyncToken: encrypt(TOKEN, sails.config.session.secret),
    });
    sails.config.custom.githubSyncToken = ENV_TOKEN;

    const shown = await getConfig(admin);
    const cleared = await patchConfig(admin, { githubSyncToken: null });

    expect(shown.body.item).to.include({
      isGithubSyncTokenSet: true,
      isGithubSyncTokenFromEnvironment: true,
      isGithubSyncTokenStored: true,
    });
    expect(cleared.status).to.equal(200);
    expect(cleared.body.item).to.include({
      isGithubSyncTokenSet: true,
      isGithubSyncTokenFromEnvironment: true,
      isGithubSyncTokenStored: false,
    });
    expect(await readStoredToken()).to.equal(null);
    expect(githubCalls).to.deep.equal([]);
    expect(JSON.stringify([shown.body, cleared.body])).to.not.include(ENV_TOKEN);
  });

  it('지우면(null) GitHub 를 부르지 않고 지운다', async () => {
    await Config.qm.updateOneMain({
      githubSyncToken: encrypt(TOKEN, sails.config.session.secret),
    });

    const response = await patchConfig(admin, { githubSyncToken: null });

    expect(response.status).to.equal(200);
    expect(response.body.item).to.include({
      isGithubSyncTokenSet: false,
      isGithubSyncTokenStored: false,
    });
    expect(await readStoredToken()).to.equal(null);
    expect(githubCalls).to.deep.equal([]);
  });

  it('SECRET_KEY 가 바뀌어 풀 수 없는 토큰은 설정되지 않은 것으로 보이되, 저장된 값이 있다고 알려 지울 수 있게 한다', async () => {
    await Config.qm.updateOneMain({ githubSyncToken: encrypt(TOKEN, 'other-secret') });

    const response = await getConfig(admin);

    expect(response.body.item).to.include({
      isGithubSyncTokenSet: false,
      isGithubSyncTokenStored: true,
    });
  });

  it('관리자가 아니면 토큰을 바꾸지 못한다', async () => {
    const response = await patchConfig(member, { githubSyncToken: TOKEN });

    expect(response.status).to.equal(404);
    expect(await readStoredToken()).to.equal(null);
    expect(githubCalls).to.deep.equal([]);
  });

  it('운영에서 SECRET_KEY 가 공개된 기본값이면 토큰을 저장하지 않는다(DB 백업만으로 풀 수 있어서). 지우기는 된다', async () => {
    const savedSecret = sails.config.session.secret;
    const savedEnvironment = sails.config.environment;
    sails.config.session.secret = 'notsecretkey';
    sails.config.environment = 'production';

    let saved;
    let removed;

    try {
      saved = await patchConfig(admin, { githubSyncToken: TOKEN });
      removed = await patchConfig(admin, { githubSyncToken: null });
    } finally {
      sails.config.session.secret = savedSecret;
      sails.config.environment = savedEnvironment;
    }

    expect(saved.status).to.equal(409);
    expect(saved.body.message).to.equal('Secret key is the default');
    expect(JSON.stringify(saved.body)).to.not.include(TOKEN);
    expect(githubCalls).to.deep.equal([]);
    expect(removed.status).to.equal(200);
    expect(await readStoredToken()).to.equal(null);
  });

  it('겹친 저장(다른 관리자가 그사이 지움)이 있어도 알림은 알리는 때의 지금 상태를 보낸다', async () => {
    // 이 요청이 저장한 바로 뒤에 다른 요청이 토큰을 지우고 먼저 끝났다
    const { updateOneMain } = Config.qm;
    Config.qm.updateOneMain = async (values) => {
      Config.qm.updateOneMain = updateOneMain;
      const config = await updateOneMain(values);
      await updateOneMain({ githubSyncToken: null });
      return config;
    };

    try {
      await patchConfig(admin, { githubSyncToken: TOKEN });
    } finally {
      Config.qm.updateOneMain = updateOneMain;
    }

    const configUpdates = broadcasts.filter(({ event }) => event === 'configUpdate');
    expect(bootstrapUpdates().map(({ room }) => room)).to.include(`user:${member.user.id}`);
    expect(
      bootstrapUpdates().every(({ data }) => data.item.isGithubSyncEnabled === false),
    ).to.equal(true);
    expect(configUpdates).to.not.have.lengthOf(0);
    expect(configUpdates.every(({ data }) => data.item.isGithubSyncTokenSet === false)).to.equal(
      true,
    );
  });
});
