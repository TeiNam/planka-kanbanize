/*!
 * 캘린더 기간 조회 saga 테스트
 * 빠르게 달을 넘겨도 늦게 온 앞 응답이 새 결과를 덮지 않는지, 소켓이 다시 연결되면 마지막 조건으로 다시 받는지 확인한다
 */

import { call, put, select } from 'redux-saga/effects';

import actions from '../../actions';
import api from '../../api';
import request from '../../sagas/core/request';
import selectors from '../../selectors';
import { fetchCalendar, refetchCalendar } from '../../sagas/core/services/calendar-events';

jest.mock('../../api', () => ({
  __esModule: true,
  default: { getCalendar: jest.fn() },
}));

jest.mock('../../sagas/core/request', () => ({
  __esModule: true,
  default: jest.fn(),
}));

const params = { projectIds: ['p1', 'p2'], startDate: '2026-11-28', endDate: '2027-01-03' };

const response = {
  items: [{ id: 'c1', name: 'Card', dueDate: '2026-12-01T00:00:00.000Z', boardId: 'b1' }],
  included: { calendarEvents: [], boards: [{ id: 'b1', projectId: 'p1' }], projects: [] },
};

// 요청을 알리고 api 를 부르는 단계까지 진행한다
const startSaga = (sagaParams) => {
  const saga = fetchCalendar(sagaParams);
  const started = saga.next().value;
  const requested = saga.next().value;

  return { saga, started, requested };
};

describe('fetchCalendar saga', () => {
  it('요청을 알리고 고른 프로젝트 id 를 쉼표로 이어 보낸 뒤 결과를 넘긴다', () => {
    const { saga, started, requested } = startSaga(params);

    expect(started).toEqual(put(actions.fetchCalendar(params)));
    expect(requested).toEqual(
      call(request, api.getCalendar, {
        projectIds: 'p1,p2',
        startDate: '2026-11-28',
        endDate: '2027-01-03',
      }),
    );
    expect(saga.next(response).value).toEqual(
      put(actions.fetchCalendar.success(response.items, response.included)),
    );
    expect(saga.next().done).toBe(true);
  });

  it('101개 이상이면 projectIds 없이 보낸다(idsInput 한도)', () => {
    const manyParams = {
      ...params,
      projectIds: Array.from({ length: 101 }, (_, index) => `p${index}`),
    };

    const { requested } = startSaga(manyParams);

    expect(requested).toEqual(
      call(request, api.getCalendar, { startDate: '2026-11-28', endDate: '2027-01-03' }),
    );
  });

  it('응답 전에 새 요청이 시작되면 앞 결과는 버린다', () => {
    const first = startSaga(params);
    const second = startSaga({ ...params, startDate: '2026-12-26', endDate: '2027-02-07' });

    // 늦게 온 앞 응답: 아무것도 넘기지 않고 끝난다
    expect(first.saga.next(response)).toEqual({ done: true, value: undefined });

    expect(second.saga.next(response).value).toEqual(
      put(actions.fetchCalendar.success(response.items, response.included)),
    );
  });

  it('실패하면 최신 요청일 때만 failure 를 넘긴다', () => {
    const first = startSaga(params);
    const second = startSaga(params);
    const error = { message: 'Network error' };

    expect(first.saga.throw(error)).toEqual({ done: true, value: undefined });
    expect(second.saga.throw(error).value).toEqual(put(actions.fetchCalendar.failure(error)));
  });
});

describe('refetchCalendar saga', () => {
  it('캘린더 화면에서 다시 연결되면 마지막 조건으로 다시 받는다', () => {
    const saga = refetchCalendar();

    expect(saga.next().value).toEqual(select(selectors.selectPath));
    expect(saga.next({ isCalendarView: true }).value).toEqual(
      select(selectors.selectCalendarFetchState),
    );
    expect(saga.next({ params }).value).toEqual(call(fetchCalendar, params));
    expect(saga.next().done).toBe(true);
  });

  it('캘린더 화면이 아니면 다시 받지 않는다', () => {
    const saga = refetchCalendar();

    saga.next();
    saga.next({ boardId: 'b1' });

    expect(saga.next({ params }).done).toBe(true);
  });

  it('받은 적이 없으면 다시 받지 않는다', () => {
    const saga = refetchCalendar();

    saga.next();
    saga.next({ isCalendarView: true });

    expect(saga.next({ params: null }).done).toBe(true);
  });
});
