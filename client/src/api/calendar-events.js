/*!
 * Copyright (c) 2024 PLANKA Software GmbH
 * Licensed under the Fair Use License: https://github.com/plankanban/planka/blob/master/LICENSE.md
 */

import socket from './socket';

/* Actions */

const createCalendarEvent = (projectId, data, headers) =>
  socket.post(`/projects/${projectId}/calendar-events`, data, headers);

const updateCalendarEvent = (id, data, headers) =>
  socket.patch(`/calendar-events/${id}`, data, headers);

const deleteCalendarEvent = (id, headers) =>
  socket.delete(`/calendar-events/${id}`, undefined, headers);

// 월 단위 한국 공휴일 조회 (읽기 전용 GET). 서버가 내장 공휴일 데이터에서 돌려준다.
// month 는 서버 규약상 1~12 이다 (JS Date 의 0-indexed 가 아님).
const fetchHolidays = (projectId, data, headers) =>
  socket.get(`/projects/${projectId}/holidays`, data, headers);

export default {
  createCalendarEvent,
  updateCalendarEvent,
  deleteCalendarEvent,
  fetchHolidays,
};
