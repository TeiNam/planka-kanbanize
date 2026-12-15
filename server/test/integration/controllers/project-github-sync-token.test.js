/**
 * 프로젝트 설정에서 넣는 GitHub 동기화 토큰(PUT·DELETE /api/projects/:id/github-sync-token) 통합 테스트.
 * Postgres 테스트 DB 에서만 돈다(실행법은 helpers/github-sync-sync-card.test.js 머리말).
 * 실제 GitHub 는 부르지 않는다: 토큰 확인(GET /rate_limit)은 전역 fetch 를 바꿔 흉내 낸다.
 */

const request = require('supertest');
const { expect } = require('chai');

const { decrypt } = require('../../../utils/secret-box');
const {
  createApiKeyUser,
  createFixture,
  skipUnlessPostgres,
} = require('../../fixtures/github-sync');

const TOKEN = 'github_pat_11AAAAAAA0abcdefghijklmnopqrstuvwxyz';
const OTHER_TOKEN = 'ghp_0123456789abcdefghijklmnopqrstuvwxyzAB';
const GITHUB_API_URL = 'https://api.github.com/';

describe('controllers/projects github sync token', () => {
  let fixture;
  let manager;
  let member;
  let admin;
  let outsider;
  let savedFetch;
  let savedBroadcast;
  let savedSendWebhooks;
  let githubCalls;
  let broadcasts;
  let webhookPayloads;

  before(skipUnlessPostgres);

  before(async () => {
    manager = await createApiKeyUser('project-token-manager');
    member = await createApiKeyUser('project-token-member');
    admin = await createApiKeyUser('project-token-admin', User.Roles.ADMIN);
    outsider = await createApiKeyUser('project-token-outsider');
    fixture = await createFixture({ user: manager.user, token: null });

    await ProjectManager.create({ projectId: fixture.project.id, userId: manager.user.id });
    await BoardMembership.create({
      projectId: fixture.project.id,
      boardId: fixture.board.id,
      userId: member.user.id,
      role: BoardMembership.Roles.EDITOR,
    });
  });

  // GitHub 응답만 흉내 내고 나머지는 원래 fetch 로 보낸다. 토큰이 담긴 헤더는 기록하지 않는다.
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
    await ProjectGithubSyncToken.qm.deleteOneByProjectId(fixture.project.id);
    await Project.qm.updateOne(fixture.project.id, { isGithubSyncTokenSet: false });

    githubCalls = [];
    savedFetch = global.fetch;
    respondWith(200);

    broadcasts = [];
    savedBroadcast = sails.sockets.broadcast;
    sails.sockets.broadcast = (room, event, data) => {
      broadcasts.push({ room, event, data });
    };

    webhookPayloads = [];
    savedSendWebhooks = sails.helpers.utils.sendWebhooks;
    sails.helpers.utils.sendWebhooks = {
      with: ({ buildData, buildPrevData }) => {
        webhookPayloads.push(buildData(), buildPrevData && buildPrevData());
      },
    };
  });

  afterEach(async () => {
    global.fetch = savedFetch;
    sails.sockets.broadcast = savedBroadcast;
    sails.helpers.utils.sendWebhooks = savedSendWebhooks;
    await ProjectGithubSyncToken.qm.deleteOneByProjectId(fixture.project.id);
  });

  const putToken = ({ apiKey }, token) =>
    request(sails.hooks.http.app)
      .put(`/api/projects/${fixture.project.id}/github-sync-token`)
      .set('X-Api-Key', apiKey)
      .send({ token });

  const deleteToken = ({ apiKey }) =>
    request(sails.hooks.http.app)
      .delete(`/api/projects/${fixture.project.id}/github-sync-token`)
      .set('X-Api-Key', apiKey);

  const get = ({ apiKey }, path) =>
    request(sails.hooks.http.app).get(path).set('X-Api-Key', apiKey);

  const readStoredToken = async () =>
    ProjectGithubSyncToken.qm.getOneByProjectId(fixture.project.id);

  it('매니저가 넣은 토큰은 GitHub 확인 뒤 암호화해 저장하고 응답에는 isGithubSyncTokenSet 만 보인다', async () => {
    const response = await putToken(manager, TOKEN);
    const stored = await readStoredToken();

    expect(response.status).to.equal(200);
    expect(response.body.item).to.include({ id: fixture.project.id, isGithubSyncTokenSet: true });
    expect(githubCalls).to.deep.equal([`${GITHUB_API_URL}rate_limit`]);
    expect(stored.token).to.not.include(TOKEN);
    expect(decrypt(stored.token, sails.config.session.secret)).to.equal(TOKEN);
  });

  it('응답·projectUpdate 소켓·웹훅·프로젝트 조회·보드 조회 어디에도 토큰과 암호문이 없다', async () => {
    await putToken(manager, TOKEN);
    const { token: ciphertext } = await readStoredToken();
    const responses = await Promise.all([
      putToken(manager, TOKEN),
      get(manager, '/api/projects'),
      get(manager, `/api/projects/${fixture.project.id}`),
      get(manager, `/api/boards/${fixture.board.id}`),
    ]);
    const everything = JSON.stringify([
      responses.map(({ body }) => body),
      broadcasts,
      webhookPayloads,
    ]);

    expect(broadcasts.map(({ event }) => event)).to.include('projectUpdate');
    expect(webhookPayloads.length).to.be.above(0);
    expect(everything).to.include('isGithubSyncTokenSet');
    expect(everything).to.not.include(TOKEN);
    expect(everything).to.not.include((await readStoredToken()).token);
    expect(everything).to.not.include(ciphertext);
  });

  it('서버 admin 이라도 그 프로젝트 매니저가 아니면 403, 보드 멤버도 403, 프로젝트를 볼 수 없는 사용자는 404', async () => {
    const responses = await Promise.all([
      putToken(admin, TOKEN),
      deleteToken(admin),
      putToken(member, TOKEN),
      putToken(outsider, TOKEN),
      deleteToken(outsider),
    ]);

    expect(responses.map(({ status }) => status)).to.deep.equal([403, 403, 403, 404, 404]);
    expect(await readStoredToken()).to.equal(null);
    expect(githubCalls).to.deep.equal([]);
  });

  it('형식이 틀리면 GitHub 를 부르기 전에 422 이고 넣은 값을 되돌리지 않는다(앞뒤 공백·줄바꿈 포함)', async () => {
    const values = ['short', 'has space inside 0123456789', ` ${TOKEN}\n`];
    const responses = await Promise.all(values.map((value) => putToken(manager, value)));

    responses.forEach((response, index) => {
      expect(response.status).to.equal(422);
      expect(response.body.message).to.equal('Invalid GitHub token');
      expect(JSON.stringify(response.body)).to.not.include(values[index].trim());
    });
    expect(githubCalls).to.deep.equal([]);
    expect(await readStoredToken()).to.equal(null);
  });

  it('GitHub 가 거절(401)하면 422 GitHub token rejected, 장애(500)면 422 GitHub unavailable, 둘 다 저장하지 않는다', async () => {
    respondWith(401);
    const rejected = await putToken(manager, TOKEN);
    respondWith(500);
    const unavailable = await putToken(manager, TOKEN);

    expect(rejected.status).to.equal(422);
    expect(rejected.body.message).to.equal('GitHub token rejected');
    expect(unavailable.status).to.equal(422);
    expect(unavailable.body.message).to.equal('GitHub unavailable');
    expect(await readStoredToken()).to.equal(null);
    expect((await Project.qm.getOneById(fixture.project.id)).isGithubSyncTokenSet).to.equal(false);
  });

  it('운영에서 SECRET_KEY 가 공개 예시면 409 로 넣지 못하고, 지우기는 된다', async () => {
    await putToken(manager, TOKEN);
    const savedEnvironment = sails.config.environment;
    const savedSecret = sails.config.session.secret;
    sails.config.environment = 'production';
    sails.config.session.secret = 'notsecretkey';

    let blocked;
    let cleared;
    try {
      blocked = await putToken(manager, OTHER_TOKEN);
      cleared = await deleteToken(manager);
    } finally {
      sails.config.environment = savedEnvironment;
      sails.config.session.secret = savedSecret;
    }

    expect(blocked.status).to.equal(409);
    expect(blocked.body.message).to.equal('Secret key is the default');
    expect(cleared.status).to.equal(200);
    expect(await readStoredToken()).to.equal(null);
  });

  it('지우면 토큰 행이 사라지고 isGithubSyncTokenSet false, 없을 때 지워도 200', async () => {
    await putToken(manager, TOKEN);
    const cleared = await deleteToken(manager);
    const again = await deleteToken(manager);

    expect(cleared.status).to.equal(200);
    expect(cleared.body.item.isGithubSyncTokenSet).to.equal(false);
    expect(again.status).to.equal(200);
    expect(await readStoredToken()).to.equal(null);
    expect(githubCalls).to.deep.equal([`${GITHUB_API_URL}rate_limit`]);
  });

  it('토큰을 바꾸면 다음 getToken 부터 새 토큰을 쓴다', async () => {
    await putToken(manager, TOKEN);
    await putToken(manager, OTHER_TOKEN);

    expect(
      await sails.helpers.githubSync.getToken.with({ projectId: fixture.project.id }),
    ).to.equal(OTHER_TOKEN);
  });

  it('GitHub 확인 동안 다른 요청이 표시를 바꿨어도 저장 뒤 표시는 실제 토큰 행과 같다', async () => {
    // PUT 이 GitHub 확인을 기다리는 사이 DELETE 가 끝나 DB 표시는 false 인데, PUT 이 쥔 프로젝트는 true 인 상황
    const staleProject = {
      ...(await Project.qm.getOneById(fixture.project.id)),
      isGithubSyncTokenSet: true,
    };

    const saved = await sails.helpers.projects.updateGithubSyncToken.with({
      project: staleProject,
      token: TOKEN,
      actorUser: manager.user,
    });
    const reloaded = await Project.qm.getOneById(fixture.project.id);

    expect(await readStoredToken()).to.not.equal(null);
    expect(reloaded.isGithubSyncTokenSet).to.equal(true);
    expect(saved.isGithubSyncTokenSet).to.equal(true);
  });

  it('서버 전체 GitHub 설정은 없다(bootstrap·config 에 GitHub 값이 없다)', async () => {
    const bootstrap = await get(manager, '/api/bootstrap');

    expect(bootstrap.body.item).to.not.have.property('isGithubSyncEnabled');
    expect(JSON.stringify((await get(admin, '/api/config')).body)).to.not.match(/github/i);
  });
});
