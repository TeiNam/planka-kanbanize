/*!
 * Copyright (c) 2024 PLANKA Software GmbH
 * Licensed under the Fair Use License: https://github.com/plankanban/planka/blob/master/LICENSE.md
 */

import { call, put, select } from 'redux-saga/effects';

import request from '../request';
import selectors from '../../../selectors';
import actions from '../../../actions';
import api from '../../../api';
import { createLocalId } from '../../../utils/local-id';

export function* createCalendarEvent(projectId, data) {
  // 낙관적 업데이트: 임시 localId로 먼저 스토어에 추가
  const localId = yield call(createLocalId);

  yield put(
    actions.createCalendarEvent({
      ...data,
      projectId,
      id: localId,
    }),
  );

  let calendarEvent;
  try {
    ({ item: calendarEvent } = yield call(request, api.createCalendarEvent, projectId, data));
  } catch (error) {
    // 실패 시 localId 기준으로 롤백
    yield put(actions.createCalendarEvent.failure(localId, error));
    return;
  }

  // 성공 시 localId를 서버가 반환한 실제 항목으로 교체
  yield put(actions.createCalendarEvent.success(localId, calendarEvent));
}

export function* createCalendarEventInCurrentProject(data) {
  const { projectId } = yield select(selectors.selectPath);

  yield call(createCalendarEvent, projectId, data);
}

export function* handleCalendarEventCreate(calendarEvent) {
  yield put(actions.handleCalendarEventCreate(calendarEvent));
}

export function* updateCalendarEvent(id, data) {
  yield put(actions.updateCalendarEvent(id, data));

  let calendarEvent;
  try {
    ({ item: calendarEvent } = yield call(request, api.updateCalendarEvent, id, data));
  } catch (error) {
    yield put(actions.updateCalendarEvent.failure(id, error));
    return;
  }

  yield put(actions.updateCalendarEvent.success(calendarEvent));
}

export function* handleCalendarEventUpdate(calendarEvent) {
  yield put(actions.handleCalendarEventUpdate(calendarEvent));
}

export function* deleteCalendarEvent(id) {
  yield put(actions.deleteCalendarEvent(id));

  let calendarEvent;
  try {
    ({ item: calendarEvent } = yield call(request, api.deleteCalendarEvent, id));
  } catch (error) {
    yield put(actions.deleteCalendarEvent.failure(id, error));
    return;
  }

  yield put(actions.deleteCalendarEvent.success(calendarEvent));
}

export function* handleCalendarEventDelete(calendarEvent) {
  yield put(actions.handleCalendarEventDelete(calendarEvent));
}

// projectIds 는 서버 idsInput 한도(100개)까지만 싣는다. 넘으면 빼고 받아 화면이 고른 범위로 거른다.
const MAX_CALENDAR_PROJECT_IDS = 100;

// 캘린더 기간 조회 요청 번호. 달을 빠르게 넘길 때 늦게 온 앞 응답이 새 결과를 덮지 않게 최신 요청의 결과만 넘긴다.
let lastCalendarRequestId = 0;

// params: { projectIds: string[](비어 있지 않음), startDate, endDate }
export function* fetchCalendar(params) {
  lastCalendarRequestId += 1;
  const requestId = lastCalendarRequestId;

  yield put(actions.fetchCalendar(params));

  const data = {
    ...(params.projectIds.length <= MAX_CALENDAR_PROJECT_IDS && {
      projectIds: params.projectIds.join(','),
    }),
    startDate: params.startDate,
    endDate: params.endDate,
  };

  let items;
  let included;
  try {
    ({ items, included } = yield call(request, api.getCalendar, data));
  } catch (error) {
    if (requestId === lastCalendarRequestId) {
      yield put(actions.fetchCalendar.failure(error));
    }

    return;
  }

  if (requestId !== lastCalendarRequestId) {
    return;
  }

  yield put(actions.fetchCalendar.success(items, included));
}

// 다시 연결되면 일정 리듀서가 일정을 비우고 보드가 없는 캘린더 화면에는 다시 채울 것이 없으므로, 마지막 조건으로 다시 받는다
export function* refetchCalendar() {
  const { isCalendarView } = yield select(selectors.selectPath);
  const { params } = yield select(selectors.selectCalendarFetchState);

  if (isCalendarView && params) {
    yield call(fetchCalendar, params);
  }
}

export default {
  createCalendarEvent,
  createCalendarEventInCurrentProject,
  handleCalendarEventCreate,
  updateCalendarEvent,
  handleCalendarEventUpdate,
  deleteCalendarEvent,
  handleCalendarEventDelete,
  fetchCalendar,
  refetchCalendar,
};
