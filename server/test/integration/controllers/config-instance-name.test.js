/**
 * 관리 화면에서 바꾸는 표시 이름(좌측 상단 로고·로그인 화면·탭 제목, PATCH /api/config · GET /api/bootstrap) 통합 테스트.
 * Postgres 테스트 DB 에서만 돈다(실행법은 helpers/github-sync-sync-card.test.js 머리말).
 */

const request = require('supertest');
const { expect } = require('chai');

const { createApiKeyUser, skipUnlessPostgres } = require('../../fixtures/github-sync');

describe('controllers/config instance name', () => {
  let admin;
  let member;
  let savedBroadcast;
  let broadcasts;

  before(skipUnlessPostgres);

  before(async () => {
    admin = await createApiKeyUser('instance-name-admin', User.Roles.ADMIN);
    member = await createApiKeyUser('instance-name-member');
  });

  beforeEach(async () => {
    await Config.qm.updateOneMain({ instanceName: null });

    broadcasts = [];
    savedBroadcast = sails.sockets.broadcast;
    sails.sockets.broadcast = (room, event, data) => {
      broadcasts.push({ room, event, data });
    };
  });

  afterEach(async () => {
    sails.sockets.broadcast = savedBroadcast;
    await Config.qm.updateOneMain({ instanceName: null });
  });

  const patchConfig = ({ apiKey }, body) =>
    request(sails.hooks.http.app).patch('/api/config').set('X-Api-Key', apiKey).send(body);

  // 로그인 화면이 쓰므로 로그인하지 않은 요청에도 보여야 한다
  const getAnonymousBootstrap = () => request(sails.hooks.http.app).get('/api/bootstrap');

  const bootstrapUpdates = () => broadcasts.filter(({ event }) => event === 'bootstrapUpdate');

  it('관리자가 넣은 이름은 앞뒤 공백을 빼고 저장하며, 로그인하지 않은 bootstrap 에도 보인다', async () => {
    const response = await patchConfig(admin, { instanceName: '  우리 팀 보드  ' });
    const bootstrap = (await getAnonymousBootstrap()).body.item;

    expect(response.status).to.equal(200);
    expect(response.body.item.instanceName).to.equal('우리 팀 보드');
    expect(bootstrap.instanceName).to.equal('우리 팀 보드');
  });

  it('이름을 바꾸면 모든 사용자에게 bootstrapUpdate 로 새 이름을 알린다', async () => {
    await patchConfig(admin, { instanceName: '우리 팀' });
    const updates = bootstrapUpdates();

    expect(updates.map(({ room }) => room)).to.include(`user:${member.user.id}`);
    expect(updates.map(({ room }) => room)).to.include(`user:${admin.user.id}`);
    expect(updates.every(({ data }) => data.item.instanceName === '우리 팀')).to.equal(true);
  });

  it('이름을 건드리지 않은 저장은 bootstrapUpdate 를 보내지 않는다', async () => {
    await patchConfig(admin, { smtpSecure: false });

    expect(bootstrapUpdates()).to.deep.equal([]);
  });

  it('null 이나 공백만 넣으면 이름을 지운다(화면은 PLANKA 로 돌아감)', async () => {
    await patchConfig(admin, { instanceName: '우리 팀' });
    const blank = await patchConfig(admin, { instanceName: '   ' });
    await patchConfig(admin, { instanceName: '우리 팀' });
    const cleared = await patchConfig(admin, { instanceName: null });

    expect(blank.status).to.equal(200);
    expect(blank.body.item.instanceName).to.equal(null);
    expect(cleared.body.item.instanceName).to.equal(null);
    expect((await getAnonymousBootstrap()).body.item.instanceName).to.equal(null);
  });

  it('32자를 넘는 이름은 400 으로 막는다', async () => {
    const response = await patchConfig(admin, { instanceName: 'a'.repeat(33) });

    expect(response.status).to.equal(400);
    expect((await Config.qm.getOneMain()).instanceName).to.equal(null);
  });

  it('관리자가 아니면 바꿀 수 없다', async () => {
    const response = await patchConfig(member, { instanceName: '우리 팀' });

    expect(response.status).to.equal(404);
    expect((await Config.qm.getOneMain()).instanceName).to.equal(null);
  });
});
