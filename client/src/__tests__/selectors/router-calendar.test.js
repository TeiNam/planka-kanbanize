/*!
 * 캘린더 주소의 selectPath 테스트
 * /calendar(전체 캘린더)와 /projects/:id/calendar(프로젝트 캘린더)를 캘린더 화면으로 읽고, 못 보는 프로젝트는 숨긴다
 */

import orm from '../../orm';
import { selectPath } from '../../selectors/router';
import Paths from '../../constants/Paths';

const USER_ID = 'user-1';
const VISIBLE_PROJECT_ID = 'project-1';
const OTHER_PROJECT_ID = 'project-2';

// user-1 은 project-1 의 보드 멤버이고 project-2 에는 멤버십이 없다
const createState = (pathname) => {
  const session = orm.session(orm.getEmptyState());

  session.User.create({ id: USER_ID, name: 'Tester', role: 'boardUser' });
  session.Project.create({ id: VISIBLE_PROJECT_ID, name: 'Visible' });
  session.Project.create({ id: OTHER_PROJECT_ID, name: 'Other' });
  session.Board.create({
    id: 'board-1',
    projectId: VISIBLE_PROJECT_ID,
    name: 'Board',
    position: 1,
  });
  session.Board.create({ id: 'board-2', projectId: OTHER_PROJECT_ID, name: 'Board', position: 1 });
  session.BoardMembership.create({
    id: 'bm-1',
    boardId: 'board-1',
    userId: USER_ID,
    role: 'editor',
  });

  return {
    orm: session.state,
    auth: { userId: USER_ID },
    router: { location: { pathname } },
  };
};

describe('selectPath - 캘린더 주소', () => {
  it('/calendar 는 프로젝트 없이 캘린더 화면이다', () => {
    expect(selectPath(createState(Paths.CALENDAR))).toEqual({ isCalendarView: true });
  });

  it('/projects/:id/calendar 는 볼 수 있는 프로젝트면 그 프로젝트의 캘린더 화면이다', () => {
    const pathname = Paths.PROJECTS_CALENDAR.replace(':id', VISIBLE_PROJECT_ID);

    expect(selectPath(createState(pathname))).toEqual({
      projectId: VISIBLE_PROJECT_ID,
      isCalendarView: true,
    });
  });

  it('볼 수 없는 프로젝트면 projectId 가 null 이다', () => {
    const pathname = Paths.PROJECTS_CALENDAR.replace(':id', OTHER_PROJECT_ID);

    expect(selectPath(createState(pathname))).toEqual({ projectId: null });
  });

  it('없는 프로젝트면 projectId 가 null 이다', () => {
    const pathname = Paths.PROJECTS_CALENDAR.replace(':id', 'project-404');

    expect(selectPath(createState(pathname))).toEqual({ projectId: null });
  });

  it('/projects/:id 는 여전히 캘린더 화면이 아니다', () => {
    const pathname = Paths.PROJECTS.replace(':id', VISIBLE_PROJECT_ID);

    expect(selectPath(createState(pathname))).toEqual({ projectId: VISIBLE_PROJECT_ID });
  });
});
