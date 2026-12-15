/*!
 * 보드 캘린더 마감일 카드 셀렉터 단위 테스트
 * selectDueDateCardsForCurrentBoard 검증
 * - 지금 보드의 카드 중 실효 task 리스트(서브컬럼은 부모 타입)에 있고 dueDate 가 있는 카드만 모은다
 * - 같은 프로젝트의 다른 보드 카드는 보드 캘린더에 섞이지 않는다(프로젝트 캘린더가 모아 보여 준다)
 * - R8.7: 카드가 dueDate 를 잃으면 셀렉터 재평가로 즉시 제외 (스냅샷 미보관)
 */

import orm from '../../orm';
import { selectDueDateCardsForCurrentBoard } from '../../selectors/boards';
import Paths from '../../constants/Paths';

const PROJECT_ID = 'project-1';
const BOARD_1_ID = 'board-1';
const BOARD_2_ID = 'board-2';
const USER_ID = 'user-1';
const PATHNAME = Paths.BOARDS.replace(':id', BOARD_1_ID);

// 프로젝트(project-1)의 두 보드(board-1, board-2)에 멤버십을 가진 user-1 이 board-1 을 보고 있다
function createState(setupCards, pathname = PATHNAME) {
  const session = orm.session(orm.getEmptyState());

  session.User.create({ id: USER_ID, name: 'Tester' });
  session.Project.create({ id: PROJECT_ID, name: 'Project' });
  session.Board.create({ id: BOARD_1_ID, projectId: PROJECT_ID, name: 'Board 1', position: 1 });
  session.Board.create({ id: BOARD_2_ID, projectId: PROJECT_ID, name: 'Board 2', position: 2 });
  session.BoardMembership.create({
    id: 'bm-1',
    boardId: BOARD_1_ID,
    userId: USER_ID,
    role: 'editor',
  });
  session.BoardMembership.create({
    id: 'bm-2',
    boardId: BOARD_2_ID,
    userId: USER_ID,
    role: 'editor',
  });
  // 칸반 리스트(type 이 KanbanListTypes 에 포함되어야 getCardsModelArray 에 잡힘)
  session.List.create({ id: 'list-1', boardId: BOARD_1_ID, type: 'task', position: 1 });
  session.List.create({ id: 'list-2', boardId: BOARD_2_ID, type: 'task', position: 1 });

  setupCards(session);

  return {
    orm: session.state,
    auth: { userId: USER_ID },
    router: { location: { pathname } },
  };
}

const createCard = (session, id, listId, dueDate, boardId = BOARD_1_ID) =>
  session.Card.create({ id, boardId, listId, name: id, position: 1, dueDate });

const idsOf = (cards) => cards.map(({ id }) => id);

describe('selectDueDateCardsForCurrentBoard', () => {
  it('지금 보드의 카드만 모은다(같은 프로젝트의 다른 보드 카드는 빠진다)', () => {
    const state = createState((session) => {
      createCard(session, 'card-board1', 'list-1', '2026-06-15T00:00:00.000Z');
      createCard(session, 'card-board2', 'list-2', '2026-06-20T00:00:00.000Z', BOARD_2_ID);
    });

    expect(selectDueDateCardsForCurrentBoard(state)).toEqual([
      { id: 'card-board1', name: 'card-board1', dueDate: '2026-06-15T00:00:00.000Z' },
    ]);
  });

  it('dueDate 가 없으면 빠진다', () => {
    const state = createState((session) => {
      createCard(session, 'card-due', 'list-1', '2026-06-15T00:00:00.000Z');
      createCard(session, 'card-no-due', 'list-1', null);
    });

    expect(idsOf(selectDueDateCardsForCurrentBoard(state))).toEqual(['card-due']);
  });

  it('task 리스트의 카드만 모으고 backlog/closed/discard 리스트 카드는 뺀다', () => {
    const state = createState((session) => {
      session.List.create({
        id: 'list-backlog',
        boardId: BOARD_1_ID,
        type: 'backlog',
        position: 2,
      });
      session.List.create({ id: 'list-closed', boardId: BOARD_1_ID, type: 'closed', position: 3 });
      session.List.create({
        id: 'list-discard',
        boardId: BOARD_1_ID,
        type: 'discard',
        position: 4,
      });

      createCard(session, 'card-task', 'list-1', '2026-06-15T00:00:00.000Z');
      createCard(session, 'card-backlog', 'list-backlog', '2026-06-16T00:00:00.000Z');
      createCard(session, 'card-closed', 'list-closed', '2026-06-17T00:00:00.000Z');
      createCard(session, 'card-discard', 'list-discard', '2026-06-18T00:00:00.000Z');
    });

    expect(idsOf(selectDueDateCardsForCurrentBoard(state))).toEqual(['card-task']);
  });

  it('closed 부모 아래 서브컬럼 카드는 빠지고 task 부모 아래 서브컬럼 카드는 들어온다', () => {
    const state = createState((session) => {
      session.List.create({ id: 'list-closed', boardId: BOARD_1_ID, type: 'closed', position: 2 });
      session.List.create({
        id: 'sub-under-closed',
        boardId: BOARD_1_ID,
        type: 'task',
        parentListId: 'list-closed',
        position: 3,
      });
      session.List.create({
        id: 'sub-under-task',
        boardId: BOARD_1_ID,
        type: 'task',
        parentListId: 'list-1',
        position: 4,
      });

      createCard(session, 'card-sub-closed', 'sub-under-closed', '2026-06-16T00:00:00.000Z');
      createCard(session, 'card-sub-task', 'sub-under-task', '2026-06-17T00:00:00.000Z');
    });

    expect(idsOf(selectDueDateCardsForCurrentBoard(state))).toEqual(['card-sub-task']);
  });

  it('보드 경로가 아니면 falsy 를 돌려준다', () => {
    const state = createState(() => {}, Paths.PROJECTS.replace(':id', PROJECT_ID));

    expect(selectDueDateCardsForCurrentBoard(state)).toBeFalsy();
  });

  it('R8.7: 카드가 dueDate 를 잃으면 재평가로 즉시 제외되어야 함 (스냅샷 미보관)', () => {
    const stateWithDue = createState((session) => {
      createCard(session, 'card-1', 'list-1', '2026-06-15T00:00:00.000Z');
    });
    const stateWithoutDue = createState((session) => {
      createCard(session, 'card-1', 'list-1', null);
    });

    expect(idsOf(selectDueDateCardsForCurrentBoard(stateWithDue))).toEqual(['card-1']);
    expect(selectDueDateCardsForCurrentBoard(stateWithoutDue)).toEqual([]);
  });
});
