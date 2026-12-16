/*!
 * 백로그 리스트 셀렉터: 같은 보드·레인에 이미 백로그가 있는지 알려 준다(백로그는 레인마다 하나)
 */

import orm from '../../orm';
import { selectBacklogListIdForBoardAndLane } from '../../selectors/boards';

const createState = (setup) => {
  const session = orm.session(orm.getEmptyState());
  setup(session);
  return { orm: session.state };
};

describe('selectBacklogListIdForBoardAndLane', () => {
  const state = createState((session) => {
    session.Board.create({ id: 'b1', name: 'Board' });
    session.List.create({ id: 'backlog', boardId: 'b1', type: 'backlog', position: 1 });
    session.List.create({ id: 'task', boardId: 'b1', type: 'task', position: 2 });
    session.List.create({
      id: 'lane-task',
      boardId: 'b1',
      swimLaneId: 'l1',
      type: 'task',
      position: 1,
    });
  });

  it('레인이 없는 보드의 백로그를 찾는다', () => {
    expect(selectBacklogListIdForBoardAndLane(state, 'b1')).toBe('backlog');
  });

  it('백로그가 없는 레인은 null 이다', () => {
    expect(selectBacklogListIdForBoardAndLane(state, 'b1', 'l1')).toBeNull();
  });
});
