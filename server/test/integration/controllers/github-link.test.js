/**
 * POST·DELETE /api/boards/:id/github-link 의 권한·설정 검사 통합 테스트.
 * Postgres 테스트 DB 에서만 돈다(실행법은 helpers/github-sync-sync-card.test.js 머리말).
 * 로그인(약관 동의 단계) 대신 API 키(X-Api-Key)로 인증하고, GitHub 는 부르지 않는다.
 */

const crypto = require('crypto');
const request = require('supertest');
const { expect } = require('chai');

const { createFixture, skipUnlessPostgres } = require('../../fixtures/github-sync');

// 키 발급 엔드포인트는 관리자 전용이라 해시를 직접 심는다
const createApiKeyUser = async (label) => {
  const prefix = crypto.randomBytes(4).toString('hex');
  const apiKey = `${prefix}_${crypto.randomBytes(16).toString('hex')}`;
  const user = await User.create({
    email: `github-link-${label}-${prefix}@test.com`,
    name: `GitHub Link ${label}`,
    role: User.Roles.BOARD_USER,
    apiKeyPrefix: prefix,
    apiKeyHash: sails.helpers.utils.hash(apiKey),
  }).fetch();

  return { user, apiKey };
};

describe('controllers/boards/github-link', () => {
  let fixture;
  let manager;
  let member;
  let outsider;
  let savedToken;

  before(skipUnlessPostgres);

  before(async () => {
    manager = await createApiKeyUser('manager');
    member = await createApiKeyUser('member');
    outsider = await createApiKeyUser('outsider');
    fixture = await createFixture({ user: manager.user });

    await ProjectManager.create({ projectId: fixture.project.id, userId: manager.user.id });
    await BoardMembership.create({
      projectId: fixture.project.id,
      boardId: fixture.board.id,
      userId: member.user.id,
      role: BoardMembership.Roles.EDITOR,
    });
  });

  beforeEach(() => {
    savedToken = sails.config.custom.githubSyncToken;
    sails.config.custom.githubSyncToken = undefined;
  });

  afterEach(() => {
    sails.config.custom.githubSyncToken = savedToken;
  });

  const link = ({ apiKey }, body = { repository: 'o/r' }) =>
    request(sails.hooks.http.app)
      .post(`/api/boards/${fixture.board.id}/github-link`)
      .set('X-Api-Key', apiKey)
      .send(body);

  const unlink = ({ apiKey }) =>
    request(sails.hooks.http.app)
      .delete(`/api/boards/${fixture.board.id}/github-link`)
      .set('X-Api-Key', apiKey);

  it('보드 멤버라도 프로젝트 관리자가 아니면 403', async () => {
    const linkResponse = await link(member);
    const unlinkResponse = await unlink(member);

    expect(linkResponse.status).to.equal(403);
    expect(linkResponse.body.message).to.equal('Not enough rights');
    expect(unlinkResponse.status).to.equal(403);
  });

  it('보드를 모르는 사용자에게는 보드가 없는 것처럼 404', async () => {
    expect((await link(outsider)).status).to.equal(404);
    expect((await unlink(outsider)).status).to.equal(404);
  });

  it('토큰이 없으면 프로젝트 관리자라도 연결은 422', async () => {
    const response = await link(manager);

    expect(response.status).to.equal(422);
    expect(response.body.message).to.equal('GitHub sync not configured');
  });

  it('저장소 형식이 틀리면 GitHub 를 부르기 전에 422', async () => {
    sails.config.custom.githubSyncToken = 'not-a-real-token';

    const response = await link(manager, { repository: 'o/..' });

    expect(response.status).to.equal(422);
    expect(response.body.message).to.equal('Invalid repository');
  });

  it('프로젝트 관리자는 토큰 없이도 연결을 끊는다', async () => {
    const response = await unlink(manager);

    expect(response.status).to.equal(200);
    expect(response.body.item).to.include({
      githubRepository: null,
      githubLinkedAt: null,
      githubSyncedAt: null,
      githubLinkedByUserId: null,
    });
  });
});
