const { expect } = require('chai');
const request = require('supertest');

// 기간 캘린더 API 통합 테스트 — 여러 프로젝트에 걸친 마감일 카드와 일정을 기간으로 받는다.
// 볼 수 있는 범위는 projects/index 와 같다: 관리자는 프로젝트의 모든 보드, admin 은 공유 프로젝트의 모든 보드, 그 밖은 멤버 보드만.
describe('기간 캘린더 API 통합 테스트', () => {
  let app;

  const users = {};
  const tokens = {};
  const projects = {};
  const boards = {};
  const lists = {};
  const cards = {};
  const events = {};

  const range = { startDate: '2026-03-01', endDate: '2026-03-31' };
  const inRange = '2026-03-10T12:00:00.000Z';

  const createUser = async (key, role) => {
    users[key] = await User.qm.createOne({
      email: `calendar-index-${key}@test.com`,
      password: 'password123',
      name: `Calendar Index ${key}`,
      role,
    });

    const { token } = sails.helpers.utils.createJwtToken(users[key].id);
    await sails.helpers.sessions.createOne.with({
      values: {
        accessToken: token,
        userId: users[key].id,
        remoteAddress: '127.0.0.1',
      },
    });

    tokens[key] = token;
  };

  // 관리자 소유(비공유) 프로젝트를 만든다
  const createOwnedProject = async (key, managerUser) => {
    const project = await Project.create({ name: `Calendar Index ${key}` }).fetch();
    const projectManager = await ProjectManager.create({
      projectId: project.id,
      userId: managerUser.id,
    }).fetch();

    projects[key] = await Project.updateOne({ id: project.id }).set({
      ownerProjectManagerId: projectManager.id,
    });
  };

  const createBoard = async (key, project, position) => {
    boards[key] = await Board.create({
      projectId: project.id,
      position,
      name: `Calendar Index ${key}`,
    }).fetch();
  };

  const createList = async (key, board, type, parentList) => {
    lists[key] = await List.create({
      boardId: board.id,
      type,
      position: 65536 * (Object.keys(lists).length + 1),
      name: key,
      ...(parentList && { parentListId: parentList.id, subColumnType: 'active' }),
    }).fetch();
  };

  const createCard = async (key, list, dueDate) => {
    cards[key] = await Card.create({
      boardId: list.boardId,
      listId: list.id,
      type: 'project',
      position: 65536,
      name: key,
      dueDate,
    }).fetch();
  };

  const createEvent = async (key, project, startAt, endAt) => {
    events[key] = await CalendarEvent.create({
      projectId: project.id,
      name: key,
      startAt,
      endAt,
    }).fetch();
  };

  const getCalendar = (userKey, query) => {
    const req = request(app).get('/api/calendar').query(query);

    return userKey ? req.set('Authorization', `Bearer ${tokens[userKey]}`) : req;
  };

  const idsOf = (records) => records.map(({ id }) => id);

  before(async () => {
    app = sails.hooks.http.app;

    await createUser('member', User.Roles.BOARD_USER);
    await createUser('manager', User.Roles.PROJECT_OWNER);
    await createUser('admin', User.Roles.ADMIN);
    await createUser('outsider', User.Roles.BOARD_USER);

    await createOwnedProject('A', users.manager);
    await createOwnedProject('E', users.manager); // 보드 없이 일정만 있는 프로젝트
    projects.S = await Project.create({ name: 'Calendar Index S' }).fetch(); // 공유 프로젝트

    await createBoard('A1', projects.A, 65536);
    await createBoard('A2', projects.A, 131072);
    await createBoard('S1', projects.S, 65536);

    await BoardMembership.create({
      boardId: boards.A1.id,
      projectId: projects.A.id,
      userId: users.member.id,
      role: 'viewer',
    });

    await createList('a1Task', boards.A1, List.Types.TASK);
    await createList('a1Closed', boards.A1, List.Types.CLOSED);
    await createList('a1Backlog', boards.A1, List.Types.BACKLOG);
    await createList('a1ClosedParent', boards.A1, List.Types.CLOSED);
    await createList('a1SubUnderClosed', boards.A1, List.Types.TASK, lists.a1ClosedParent);
    await createList('a1TaskParent', boards.A1, List.Types.TASK);
    await createList('a1SubUnderTask', boards.A1, List.Types.TASK, lists.a1TaskParent);
    await createList('a2Task', boards.A2, List.Types.TASK);
    await createList('s1Task', boards.S1, List.Types.TASK);

    await createCard('cFirst', lists.a1Task, '2026-03-01T00:00:00.000Z');
    await createCard('cLast', lists.a1Task, '2026-03-31T23:59:59.999Z');
    await createCard('cAfter', lists.a1Task, '2026-04-01T00:00:00.000Z');
    await createCard('cBefore', lists.a1Task, '2026-02-28T23:59:59.999Z');
    await createCard('cNoDue', lists.a1Task, null);
    await createCard('cClosed', lists.a1Closed, inRange);
    await createCard('cBacklog', lists.a1Backlog, inRange);
    await createCard('cSubClosed', lists.a1SubUnderClosed, inRange);
    await createCard('cSubTask', lists.a1SubUnderTask, inRange);
    await createCard('cA2', lists.a2Task, inRange);
    await createCard('cS', lists.s1Task, inRange);

    // 기간 앞에서 시작해 기간 안에서 끝나는 여러 날 일정, 기간 안 일정, 기간 뒤 일정
    await createEvent('eSpan', projects.A, '2026-02-25T00:00:00.000Z', '2026-03-02T00:00:00.000Z');
    await createEvent(
      'eInside',
      projects.A,
      '2026-03-15T00:00:00.000Z',
      '2026-03-16T00:00:00.000Z',
    );
    await createEvent('eAfter', projects.A, '2026-04-01T00:00:00.000Z', '2026-04-02T00:00:00.000Z');
    await createEvent('eE', projects.E, '2026-03-20T00:00:00.000Z', '2026-03-21T00:00:00.000Z');
  });

  after(async () => {
    const projectIds = idsOf(Object.values(projects));
    const boardIds = idsOf(Object.values(boards));
    const userIds = idsOf(Object.values(users));

    await CalendarEvent.destroy({ projectId: projectIds });
    await Card.destroy({ boardId: boardIds });
    await List.destroy({ boardId: boardIds });
    await BoardMembership.destroy({ boardId: boardIds });
    await Board.destroy({ id: boardIds });
    await Project.update({ id: projectIds }).set({ ownerProjectManagerId: null });
    await ProjectManager.destroy({ projectId: projectIds });
    await Project.destroy({ id: projectIds });
    await Session.destroy({ userId: userIds });
    await User.destroy({ id: userIds });
  });

  describe('입력 검증', () => {
    it('인증 없이 요청하면 401을 반환해야 함', async () => {
      await getCalendar(null, range).expect(401);
    });

    it('날짜 형식이 틀리면 400을 반환해야 함', async () => {
      await getCalendar('member', { startDate: '2026-3-01', endDate: '2026-03-31' }).expect(400);
    });

    it('없는 날짜면 400을 반환해야 함', async () => {
      await getCalendar('member', { startDate: '2026-02-30', endDate: '2026-03-31' }).expect(400);
    });

    it('끝이 시작보다 앞이면 400을 반환해야 함', async () => {
      await getCalendar('member', { startDate: '2026-03-31', endDate: '2026-03-01' }).expect(400);
    });

    it('93일이면 400, 92일이면 200을 반환해야 함', async () => {
      await getCalendar('member', { startDate: '2026-01-01', endDate: '2026-04-03' }).expect(400);
      await getCalendar('member', { startDate: '2026-01-01', endDate: '2026-04-02' }).expect(200);
    });
  });

  describe('GET /api/calendar', () => {
    it('멤버는 멤버 보드의 실효 task 리스트 카드만 기간 안에서 마감일 순으로 받아야 함', async () => {
      const res = await getCalendar('member', { ...range, projectIds: projects.A.id }).expect(200);

      expect(idsOf(res.body.items)).to.deep.equal(
        idsOf([cards.cFirst, cards.cSubTask, cards.cLast]),
      );
      expect(idsOf(res.body.included.projects)).to.deep.equal([projects.A.id]);
      expect(idsOf(res.body.included.boards)).to.deep.equal([boards.A1.id]);
      expect(idsOf(res.body.included.calendarEvents)).to.deep.equal(
        idsOf([events.eSpan, events.eInside]),
      );
    });

    it('관리자는 프로젝트의 모든 보드 카드와 보드 없는 프로젝트의 일정을 받아야 함', async () => {
      const res = await getCalendar('manager', {
        ...range,
        projectIds: `${projects.A.id},${projects.E.id}`,
      }).expect(200);

      expect(idsOf(res.body.items)).to.include(cards.cA2.id);
      expect(idsOf(res.body.included.projects)).to.have.members([projects.A.id, projects.E.id]);
      expect(idsOf(res.body.included.boards)).to.have.members([boards.A1.id, boards.A2.id]);
      expect(idsOf(res.body.included.calendarEvents)).to.include(events.eE.id);
    });

    it('projectIds 가 없으면 볼 수 있는 프로젝트 전부를 받아야 함', async () => {
      const all = await getCalendar('member', range).expect(200);
      const onlyA = await getCalendar('member', { ...range, projectIds: projects.A.id }).expect(
        200,
      );

      expect(idsOf(all.body.items)).to.deep.equal(idsOf(onlyA.body.items));
      expect(idsOf(all.body.included.projects)).to.deep.equal([projects.A.id]);
    });

    it('못 보는 프로젝트와 없는 id 는 조용히 빠져야 함', async () => {
      const res = await getCalendar('member', {
        ...range,
        projectIds: `${projects.S.id},999999999999999999`,
      }).expect(200);

      expect(res.body.items).to.deep.equal([]);
      expect(res.body.included.projects).to.deep.equal([]);
      expect(res.body.included.calendarEvents).to.deep.equal([]);
    });

    it('admin 은 공유 프로젝트를 보고 남의 소유 프로젝트는 못 봐야 함', async () => {
      const res = await getCalendar('admin', {
        ...range,
        projectIds: `${projects.S.id},${projects.A.id}`,
      }).expect(200);

      expect(idsOf(res.body.items)).to.deep.equal([cards.cS.id]);
      expect(idsOf(res.body.included.projects)).to.deep.equal([projects.S.id]);
    });

    it('outsider 는 아무것도 받지 않아야 함', async () => {
      const res = await getCalendar('outsider', range).expect(200);

      expect(res.body.items).to.deep.equal([]);
      expect(res.body.included).to.deep.equal({ calendarEvents: [], boards: [], projects: [] });
    });
  });
});
