const { expect } = require('chai');
const request = require('supertest');

// 공휴일 조회 API 통합 테스트 — 공휴일은 내장 라이브러리(@hyunbinseo/holidays-kr)에서 온다.
// 데이터 변환 자체는 helpers/calendar-fetch-holidays.test.js 에서 검증하고, 여기서는 접근 제어와 응답 형태를 본다.
describe('공휴일 조회 API 통합 테스트', () => {
  let app;
  let project;
  let board;
  let memberUser; // 보드 멤버(조회 가능)
  let memberToken;

  const createSession = async (user) => {
    const { token } = sails.helpers.utils.createJwtToken(user.id);
    await sails.helpers.sessions.createOne.with({
      values: {
        accessToken: token,
        userId: user.id,
        remoteAddress: '127.0.0.1',
      },
    });

    return token;
  };

  before(async () => {
    app = sails.hooks.http.app;

    memberUser = await User.qm.createOne({
      email: 'calendar-holiday-member@test.com',
      password: 'password123',
      name: 'Calendar Holiday Member',
      role: User.Roles.BOARD_USER,
    });

    project = await Project.create({
      name: 'Calendar Holiday Test Project',
    }).fetch();

    board = await Board.create({
      projectId: project.id,
      position: 65536,
      name: 'Calendar Holiday Test Board',
    }).fetch();

    await BoardMembership.create({
      boardId: board.id,
      projectId: project.id,
      userId: memberUser.id,
      role: 'viewer',
    });

    memberToken = await createSession(memberUser);
  });

  after(async () => {
    await BoardMembership.destroy({ boardId: board.id });
    await Board.destroyOne({ id: board.id });
    await Project.destroyOne({ id: project.id });
    await Session.destroy({ userId: memberUser.id });
    await User.destroyOne({ id: memberUser.id });
  });

  describe('GET /api/projects/:projectId/holidays', () => {
    it('보드 멤버는 해당 월의 공휴일을 { items: [{ date, name }] } 로 받아야 함', async () => {
      const res = await request(app)
        .get(`/api/projects/${project.id}/holidays`)
        .query({ year: 2026, month: 5 })
        .set('Authorization', `Bearer ${memberToken}`)
        .expect(200);

      expect(res.body.items).to.deep.include({ date: '2026-05-05', name: '어린이날' });
      expect(res.body.items.every(({ date }) => date.startsWith('2026-05-'))).to.equal(true);
    });

    it('데이터가 없는 연도는 빈 배열을 반환해야 함', async () => {
      const res = await request(app)
        .get(`/api/projects/${project.id}/holidays`)
        .query({ year: 2100, month: 1 })
        .set('Authorization', `Bearer ${memberToken}`)
        .expect(200);

      expect(res.body.items).to.deep.equal([]);
    });

    it('비멤버는 404를 반환해야 함', async () => {
      const outsider = await User.qm.createOne({
        email: 'calendar-holiday-outsider@test.com',
        password: 'password123',
        name: 'Calendar Holiday Outsider',
        role: User.Roles.BOARD_USER,
      });
      const outsiderToken = await createSession(outsider);

      await request(app)
        .get(`/api/projects/${project.id}/holidays`)
        .query({ year: 2026, month: 6 })
        .set('Authorization', `Bearer ${outsiderToken}`)
        .expect(404);

      await Session.destroy({ userId: outsider.id });
      await User.destroyOne({ id: outsider.id });
    });

    it('인증 없이 요청하면 401을 반환해야 함', async () => {
      await request(app)
        .get(`/api/projects/${project.id}/holidays`)
        .query({ year: 2026, month: 6 })
        .expect(401);
    });
  });

  // 전체 캘린더처럼 프로젝트가 없는 화면도 공휴일을 받는다. 공휴일은 라이브러리의 공개 정보라 프로젝트 권한과 상관없다.
  describe('GET /api/holidays', () => {
    it('프로젝트 없이도 로그인한 사용자는 그 달 공휴일을 받아야 함', async () => {
      const res = await request(app)
        .get('/api/holidays')
        .query({ year: 2026, month: 5 })
        .set('Authorization', `Bearer ${memberToken}`)
        .expect(200);

      expect(res.body.items).to.deep.include({ date: '2026-05-05', name: '어린이날' });
      expect(res.body.items.every(({ date }) => date.startsWith('2026-05-'))).to.equal(true);
    });

    it('보드 멤버십이 없는 사용자도 받아야 함', async () => {
      const outsider = await User.qm.createOne({
        email: 'calendar-holiday-outsider-global@test.com',
        password: 'password123',
        name: 'Calendar Holiday Global Outsider',
        role: User.Roles.BOARD_USER,
      });

      try {
        const outsiderToken = await createSession(outsider);

        const res = await request(app)
          .get('/api/holidays')
          .query({ year: 2026, month: 5 })
          .set('Authorization', `Bearer ${outsiderToken}`)
          .expect(200);

        expect(res.body.items).to.deep.include({ date: '2026-05-05', name: '어린이날' });
      } finally {
        await Session.destroy({ userId: outsider.id });
        await User.destroyOne({ id: outsider.id });
      }
    });

    it('인증 없이 요청하면 401을 반환해야 함', async () => {
      await request(app).get('/api/holidays').query({ year: 2026, month: 5 }).expect(401);
    });

    it('month 가 1~12 밖이면 400을 반환해야 함', async () => {
      await request(app)
        .get('/api/holidays')
        .query({ year: 2026, month: 13 })
        .set('Authorization', `Bearer ${memberToken}`)
        .expect(400);
    });
  });
});
