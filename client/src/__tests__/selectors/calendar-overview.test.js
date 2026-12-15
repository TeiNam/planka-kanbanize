/*!
 * 전체·프로젝트 캘린더 셀렉터 테스트
 * - 고를 수 있는 프로젝트(이름→id 순)와 보드(position 순)에 그 순서로 색을 매긴다
 * - 일정 조작은 일정 API 가 허용하는 곳(관리자 또는 그 프로젝트의 보드 멤버)에서만 된다
 * - 고른 프로젝트들의 일정만 시작 시각 순으로 준다
 */

import orm from '../../orm';
import Paths from '../../constants/Paths';
import { CALENDAR_FALLBACK_COLOR, CALENDAR_SERIES_COLORS } from '../../utils/calendar-colors';
import {
  makeSelectCalendarEventsByProjectIds,
  selectCalendarBoardsForCurrentProject,
  selectCalendarEventsForCurrentProject,
  selectCalendarProjectsForCurrentUser,
  selectCanManageCalendarEventsInCurrentProject,
} from '../../selectors/calendar-events';

const toState = (session, userId, pathname) => ({
  orm: session.state,
  auth: { userId },
  router: { location: { pathname } },
});

const addOwnedProject = (session, id, name, ownerUserId) => {
  session.Project.create({ id, name, ownerProjectManagerId: `pm-${id}`, isHidden: false });
  session.ProjectManager.create({ id: `pm-${id}`, projectId: id, userId: ownerUserId });
};

const addMembership = (session, boardId, projectId, userId, position = 1) => {
  if (!session.Board.withId(boardId)) {
    session.Board.create({ id: boardId, projectId, name: `Board ${boardId}`, position });
  }

  session.BoardMembership.create({
    id: `bm-${boardId}-${userId}`,
    boardId,
    userId,
    role: 'viewer',
  });
};

const addEvent = (session, id, projectId, startAt) =>
  session.CalendarEvent.create({
    id,
    projectId,
    name: id,
    eventKind: 'time_based',
    startAt,
    endAt: startAt,
  });

describe('selectCalendarProjectsForCurrentUser', () => {
  it('프로젝트의 표시 시간 범위를 함께 준다(전체 캘린더 범위 합치기)', () => {
    const session = orm.session(orm.getEmptyState());
    session.User.create({ id: 'u1', name: 'Member', role: 'boardUser' });
    session.User.create({ id: 'owner', name: 'Owner', role: 'projectOwner' });
    addOwnedProject(session, 'p1', 'Night', 'owner');
    session.Project.withId('p1').update({ calendarStartHour: 0, calendarEndHour: 24 });
    addMembership(session, 'b-p1', 'p1', 'u1');

    const [project] = selectCalendarProjectsForCurrentUser(toState(session, 'u1', Paths.CALENDAR));

    expect(project).toMatchObject({ calendarStartHour: 0, calendarEndHour: 24 });
  });

  it('볼 수 있는 프로젝트를 이름→id 순으로 늘어놓고 그 순서로 색을 매긴다', () => {
    const session = orm.session(orm.getEmptyState());
    session.User.create({ id: 'u1', name: 'Member', role: 'boardUser' });
    session.User.create({ id: 'owner', name: 'Owner', role: 'projectOwner' });

    addOwnedProject(session, 'p10', 'Same', 'owner');
    addOwnedProject(session, 'p9', 'Same', 'owner');
    addOwnedProject(session, 'p3', 'Beta', 'owner');
    addOwnedProject(session, 'p4', 'Alpha', 'owner');
    addOwnedProject(session, 'p-hidden', 'Gamma', 'owner');
    session.Project.withId('p-hidden').update({ isHidden: true });
    addOwnedProject(session, 'p-unseen', 'Aardvark', 'owner'); // 멤버십 없음 → 목록에 없다

    ['p10', 'p9', 'p3', 'p4', 'p-hidden'].forEach((projectId) => {
      addMembership(session, `b-${projectId}`, projectId, 'u1');
    });

    const projects = selectCalendarProjectsForCurrentUser(toState(session, 'u1', Paths.CALENDAR));

    expect(projects).toEqual([
      { id: 'p4', name: 'Alpha', isHidden: false, color: CALENDAR_SERIES_COLORS[0] },
      { id: 'p3', name: 'Beta', isHidden: false, color: CALENDAR_SERIES_COLORS[1] },
      { id: 'p-hidden', name: 'Gamma', isHidden: true, color: CALENDAR_SERIES_COLORS[2] },
      { id: 'p9', name: 'Same', isHidden: false, color: CALENDAR_SERIES_COLORS[3] },
      { id: 'p10', name: 'Same', isHidden: false, color: CALENDAR_SERIES_COLORS[4] },
    ]);
  });

  it('팔레트를 넘는 9번째 프로젝트부터는 회색이다', () => {
    const session = orm.session(orm.getEmptyState());
    session.User.create({ id: 'owner', name: 'Owner', role: 'projectOwner' });

    Array.from({ length: 9 }, (_, index) => `p${index + 1}`).forEach((projectId) => {
      addOwnedProject(session, projectId, `Project ${projectId}`, 'owner');
    });

    const projects = selectCalendarProjectsForCurrentUser(
      toState(session, 'owner', Paths.CALENDAR),
    );

    expect(projects.map(({ color }) => color)).toEqual([
      ...CALENDAR_SERIES_COLORS,
      CALENDAR_FALLBACK_COLOR,
    ]);
  });
});

describe('selectCalendarBoardsForCurrentProject', () => {
  it('볼 수 있는 보드를 position 순으로 늘어놓고 그 순서로 색을 매긴다', () => {
    const session = orm.session(orm.getEmptyState());
    session.User.create({ id: 'u1', name: 'Member', role: 'boardUser' });
    session.User.create({ id: 'owner', name: 'Owner', role: 'projectOwner' });
    addOwnedProject(session, 'p1', 'Project', 'owner');

    addMembership(session, 'b-second', 'p1', 'u1', 2);
    addMembership(session, 'b-first', 'p1', 'u1', 1);
    session.Board.create({ id: 'b-unseen', projectId: 'p1', name: 'Unseen', position: 3 });

    const pathname = Paths.PROJECTS_CALENDAR.replace(':id', 'p1');
    const boards = selectCalendarBoardsForCurrentProject(toState(session, 'u1', pathname));

    expect(boards).toEqual([
      { id: 'b-first', name: 'Board b-first', color: CALENDAR_SERIES_COLORS[0] },
      { id: 'b-second', name: 'Board b-second', color: CALENDAR_SERIES_COLORS[1] },
    ]);
  });
});

describe('일정 조작 권한', () => {
  // admin 은 멤버십 없이 공유 프로젝트(p-shared)를 볼 수 있고, p-member 에는 보드 멤버십이 있다
  const createSession = () => {
    const session = orm.session(orm.getEmptyState());
    session.User.create({ id: 'admin', name: 'Admin', role: 'admin' });
    session.User.create({ id: 'owner', name: 'Owner', role: 'projectOwner' });

    session.Project.create({ id: 'p-shared', name: 'Shared', ownerProjectManagerId: null });
    session.Board.create({ id: 'b-shared', projectId: 'p-shared', name: 'Shared', position: 1 });
    addOwnedProject(session, 'p-member', 'Member', 'owner');
    addMembership(session, 'b-member', 'p-member', 'admin');
    addOwnedProject(session, 'p-other', 'Other', 'owner');

    addEvent(session, 'e-member-late', 'p-member', '2026-12-20T09:00:00.000Z');
    addEvent(session, 'e-shared', 'p-shared', '2026-12-10T09:00:00.000Z');
    addEvent(session, 'e-member-early', 'p-member', '2026-12-01T09:00:00.000Z');
    addEvent(session, 'e-other', 'p-other', '2026-12-05T09:00:00.000Z');

    return session;
  };

  it('멤버십 없이 공유 프로젝트를 보는 admin 은 일정을 볼 수만 있다', () => {
    const state = toState(
      createSession(),
      'admin',
      Paths.PROJECTS_CALENDAR.replace(':id', 'p-shared'),
    );

    expect(selectCanManageCalendarEventsInCurrentProject(state)).toBe(false);
    expect(selectCalendarEventsForCurrentProject(state)).toEqual([
      expect.objectContaining({ id: 'e-shared', isEditable: false }),
    ]);
  });

  it('보드 멤버십이 있는 프로젝트에서는 일정을 만들고 고칠 수 있다', () => {
    const state = toState(
      createSession(),
      'admin',
      Paths.PROJECTS_CALENDAR.replace(':id', 'p-member'),
    );

    expect(selectCanManageCalendarEventsInCurrentProject(state)).toBe(true);
    expect(
      selectCalendarEventsForCurrentProject(state).map(({ isEditable }) => isEditable),
    ).toEqual([true, true]);
  });

  it('고른 프로젝트들의 일정만 시작 시각 순으로 주고, 프로젝트마다 조작 가능 여부를 붙인다', () => {
    const selectCalendarEventsByProjectIds = makeSelectCalendarEventsByProjectIds();
    const state = toState(createSession(), 'admin', Paths.CALENDAR);

    const events = selectCalendarEventsByProjectIds(state, ['p-member', 'p-shared']);

    expect(events.map(({ id, isEditable }) => [id, isEditable])).toEqual([
      ['e-member-early', true],
      ['e-shared', false],
      ['e-member-late', true],
    ]);
  });
});
