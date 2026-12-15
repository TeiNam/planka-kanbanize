/*!
 * ui.calendar 리듀서 테스트
 * 기간 조회 상태와 화면에 필요한 마감일 필드만 둔다(카드 레코드는 ORM 에 넣지 않는다)
 */

import reducer from '../../reducers/ui/calendar';
import actions from '../../actions';

const params = { projectIds: ['p1'], startDate: '2026-11-28', endDate: '2027-01-03' };

const fetchedState = {
  params,
  isFetching: false,
  error: null,
  dueCards: [
    { id: 'c0', name: 'Old', dueDate: '2026-12-02T00:00:00.000Z', boardId: 'b1', projectId: 'p1' },
  ],
};

describe('ui.calendar reducer', () => {
  it('요청하면 조건을 기억하고 받는 중이 되며, 보이던 마감일은 남긴다', () => {
    const nextParams = { ...params, startDate: '2026-12-26', endDate: '2027-02-07' };
    const state = reducer(
      { ...fetchedState, error: { message: 'old' } },
      actions.fetchCalendar(nextParams),
    );

    expect(state).toEqual({
      params: nextParams,
      isFetching: true,
      error: null,
      dueCards: fetchedState.dueCards,
    });
  });

  it('성공하면 카드마다 included.boards 로 projectId·보드 이름을 붙여 필요한 필드만 둔다', () => {
    const items = [
      {
        id: 'c1',
        name: 'Release',
        dueDate: '2026-12-24T00:00:00.000Z',
        boardId: 'b2',
        listId: 'l1',
        description: 'long text',
        isDueCompleted: false,
      },
    ];
    const included = {
      calendarEvents: [],
      boards: [{ id: 'b2', projectId: 'p2', name: 'Board' }],
      projects: [{ id: 'p2' }],
    };

    const state = reducer(
      { ...fetchedState, isFetching: true },
      actions.fetchCalendar.success(items, included),
    );

    expect(state.isFetching).toBe(false);
    expect(state.params).toEqual(params);
    expect(state.dueCards).toEqual([
      {
        id: 'c1',
        name: 'Release',
        dueDate: '2026-12-24T00:00:00.000Z',
        boardId: 'b2',
        boardName: 'Board',
        projectId: 'p2',
      },
    ]);
  });

  it('실패하면 받는 중을 끄고 오류를 두며, 보이던 마감일은 남긴다', () => {
    const error = { message: 'Network error' };
    const state = reducer(
      { ...fetchedState, isFetching: true },
      actions.fetchCalendar.failure(error),
    );

    expect(state).toEqual({ ...fetchedState, isFetching: false, error });
  });

  it('처음에는 받은 것이 없다', () => {
    expect(reducer(undefined, { type: '@@INIT' })).toEqual({
      params: null,
      isFetching: false,
      error: null,
      dueCards: [],
    });
  });
});
