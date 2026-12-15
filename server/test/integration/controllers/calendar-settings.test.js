/**
 * 프로젝트 캘린더 표시 시간 범위(PATCH /api/projects/:id)와 사용자 캘린더 기본 보기
 * (PATCH /api/users/:id) 저장 통합 테스트. Postgres 테스트 DB 에서만 돈다.
 */

const request = require('supertest');
const { expect } = require('chai');

const { createApiKeyUser, skipUnlessPostgres } = require('../../fixtures/github-sync');

describe('캘린더 설정 저장', () => {
  let project;
  let board;
  let manager;
  let member;

  before(skipUnlessPostgres);

  before(async () => {
    manager = await createApiKeyUser('calendar-settings-manager');
    member = await createApiKeyUser('calendar-settings-member');

    project = await Project.create({ name: 'Calendar Settings Project' }).fetch();
    board = await Board.create({
      projectId: project.id,
      position: 65536,
      name: 'Calendar Settings Board',
    }).fetch();

    await ProjectManager.create({ projectId: project.id, userId: manager.user.id });
    await BoardMembership.create({
      projectId: project.id,
      boardId: board.id,
      userId: member.user.id,
      role: BoardMembership.Roles.EDITOR,
    });
  });

  const patchProject = ({ apiKey }, body) =>
    request(sails.hooks.http.app)
      .patch(`/api/projects/${project.id}`)
      .set('X-Api-Key', apiKey)
      .send(body);

  const patchUser = ({ apiKey, user }, body) =>
    request(sails.hooks.http.app)
      .patch(`/api/users/${user.id}`)
      .set('X-Api-Key', apiKey)
      .send(body);

  it('새 프로젝트는 06–23 이다', async () => {
    const response = await request(sails.hooks.http.app)
      .get(`/api/projects/${project.id}`)
      .set('X-Api-Key', manager.apiKey);

    expect(response.status).to.equal(200);
    expect(response.body.item.calendarStartHour).to.equal(6);
    expect(response.body.item.calendarEndHour).to.equal(23);
  });

  it('관리자는 범위를 바꿀 수 있다', async () => {
    const response = await patchProject(manager, { calendarStartHour: 9, calendarEndHour: 19 });

    expect(response.status).to.equal(200);
    expect(response.body.item.calendarStartHour).to.equal(9);
    expect(response.body.item.calendarEndHour).to.equal(19);
  });

  it('하나만 보내도 저장된 값과 합쳐 검사한다', async () => {
    await patchProject(manager, { calendarStartHour: 9, calendarEndHour: 19 });

    expect((await patchProject(manager, { calendarStartHour: 20 })).status).to.equal(422);

    const response = await patchProject(manager, { calendarEndHour: 24 });

    expect(response.status).to.equal(200);
    expect(response.body.item.calendarStartHour).to.equal(9);
    expect(response.body.item.calendarEndHour).to.equal(24);
  });

  it('범위 밖 값은 거절한다', async () => {
    const invalidBodies = [
      { calendarStartHour: -1 },
      { calendarEndHour: 25 },
      { calendarStartHour: 10, calendarEndHour: 10 },
      { calendarStartHour: 6.5 },
    ];

    for (const body of invalidBodies) {
      const response = await patchProject(manager, body);

      expect(response.status, JSON.stringify(body)).to.be.oneOf([400, 422]);
    }
  });

  it('관리자가 아니면 바꿀 수 없다', async () => {
    const response = await patchProject(member, { calendarStartHour: 8 });

    expect(response.status).to.equal(403);
  });

  it('본인 기본 보기를 바꾼다', async () => {
    const response = await patchUser(member, { defaultCalendarView: 'week' });

    expect(response.status).to.equal(200);
    expect(response.body.item.defaultCalendarView).to.equal('week');

    expect((await patchUser(member, { defaultCalendarView: 'day' })).status).to.equal(400);
  });
});
