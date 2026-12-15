/*!
 * Copyright (c) 2024 PLANKA Software GmbH
 * Licensed under the Fair Use License: https://github.com/plankanban/planka/blob/master/LICENSE.md
 */

// 주간 보기 계산 — 표시 시간 범위, 날짜별 나누기, 겹침 배치, 끌기 맞춤(순수 함수)

// 주간 보기에 보이는 시각 범위 [startHour, endHour) 기본값 — 서버 기본값과 같다
export const DEFAULT_TIME_RANGE = { startHour: 6, endHour: 23 };

const isValidTimeRange = (startHour, endHour) =>
  Number.isInteger(startHour) &&
  Number.isInteger(endHour) &&
  startHour >= 0 &&
  endHour <= 24 &&
  startHour < endHour;

/**
 * 프로젝트의 표시 시간 범위. 값이 없거나 규칙(0 ≤ start < end ≤ 24)을 어기면 기본 범위.
 *
 * @param {{ calendarStartHour?: number, calendarEndHour?: number } | undefined} project
 * @returns {{ startHour: number, endHour: number }}
 */
export const getProjectTimeRange = (project) => {
  const { calendarStartHour, calendarEndHour } = project || {};

  return isValidTimeRange(calendarStartHour, calendarEndHour)
    ? { startHour: calendarStartHour, endHour: calendarEndHour }
    : DEFAULT_TIME_RANGE;
};

/**
 * 여러 범위를 가장 이른 시작부터 가장 늦은 끝까지 합친다(전체 캘린더). 없으면 기본 범위.
 *
 * @param {Array<{ startHour: number, endHour: number }>} ranges
 * @returns {{ startHour: number, endHour: number }}
 */
export const mergeTimeRanges = (ranges) => {
  if (ranges.length === 0) {
    return DEFAULT_TIME_RANGE;
  }

  return {
    startHour: Math.min(...ranges.map(({ startHour }) => startHour)),
    endHour: Math.max(...ranges.map(({ endHour }) => endHour)),
  };
};

const MS_PER_MINUTE = 60 * 1000;
const MS_PER_DAY = 24 * 60 * MS_PER_MINUTE;
const MINUTES_PER_HOUR = 60;
const DAYS_PER_WEEK = 7;

// 끌기는 15분 단위로 맞춘다
export const SNAP_MINUTES = 15;

// 주간 시간 칸 1시간의 높이(px)와, 짧은 일정도 제목이 읽히게 차지하는 최소 길이(분)
export const HOUR_HEIGHT_PX = 48;
export const MIN_BLOCK_MINUTES = 30;

/**
 * 분 길이를 시간 칸 높이(px)로 바꾼다.
 *
 * @param {number} minutes
 * @returns {number}
 */
export const minutesToPx = (minutes) => (minutes * HOUR_HEIGHT_PX) / MINUTES_PER_HOUR;

const parseDateKey = (dateKey) => Date.parse(`${dateKey}T00:00:00.000Z`);

const toDateKey = (time) => new Date(time).toISOString().slice(0, 10);

/**
 * 'YYYY-MM-DD' 를 days 만큼 옮긴다(달력 날짜 계산이라 UTC 로 한다).
 *
 * @param {string} dateKey
 * @param {number} days
 * @returns {string}
 */
export const shiftDateKeyByDays = (dateKey, days) =>
  toDateKey(parseDateKey(dateKey) + days * MS_PER_DAY);

/**
 * 기준 날짜가 든 주(일요일 시작) 7일. 칸 모양은 generateMonthGrid 와 같다.
 *
 * @param {string} anchorDateKey 'YYYY-MM-DD'
 * @returns {Array<{ date: string, day: number, inCurrentMonth: boolean, weekdayIndex: number }>}
 */
export const getWeekDays = (anchorDateKey) => {
  const anchorTime = parseDateKey(anchorDateKey);
  const sundayTime = anchorTime - new Date(anchorTime).getUTCDay() * MS_PER_DAY;

  return Array.from({ length: DAYS_PER_WEEK }, (_, index) => {
    const date = new Date(sundayTime + index * MS_PER_DAY);

    return {
      date: toDateKey(date),
      day: date.getUTCDate(),
      inCurrentMonth: true,
      weekdayIndex: index,
    };
  });
};

// 현지 날짜 dateKey 의 hour 시 정각(시간대·서머타임은 Date 가 맞춘다)
const getLocalHourTime = (dateKey, hour) => {
  const [year, month, day] = dateKey.split('-').map(Number);

  return new Date(year, month - 1, day, hour).getTime();
};

/**
 * 시간 일정을 보이는 날마다 나누고 표시 범위로 자른다. 분은 그날 00:00 부터다.
 * 범위에 전혀 걸치지 않는 날 부분은 빠진다. 길이 0 인 일정은 범위 안이면 그대로 낸다.
 *
 * @param {{ startAt: string|Date, endAt: string|Date }} event
 * @param {string[]} dateKeys 보이는 날(현지 날짜)
 * @param {{ startHour: number, endHour: number }} range
 * @returns {Array<{ dateKey: string, startMinute: number, endMinute: number, isClipped: boolean }>}
 */
export const getTimedSegments = (event, dateKeys, { startHour, endHour }) => {
  const eventStart = new Date(event.startAt).getTime();
  const eventEnd = new Date(event.endAt).getTime();

  return dateKeys.flatMap((dateKey) => {
    const rangeStart = getLocalHourTime(dateKey, startHour);
    const rangeEnd = getLocalHourTime(dateKey, endHour);

    const segmentStart = Math.max(eventStart, rangeStart);
    const segmentEnd = Math.min(eventEnd, rangeEnd);

    const isZeroLengthInside =
      eventStart === eventEnd && eventStart >= rangeStart && eventStart < rangeEnd;

    if (segmentEnd <= segmentStart && !isZeroLengthInside) {
      return [];
    }

    const toMinute = (time) => startHour * MINUTES_PER_HOUR + (time - rangeStart) / MS_PER_MINUTE;

    return [
      {
        dateKey,
        startMinute: toMinute(segmentStart),
        endMinute: toMinute(segmentEnd),
        isClipped: segmentStart > eventStart || segmentEnd < eventEnd,
      },
    ];
  });
};

/**
 * 하루 안에서 겹치는 일정 묶음마다 열을 나눈다. 먼저 시작한 것이 왼쪽, 같은 시각이면 긴 것이 왼쪽.
 *
 * @param {Array<{ id: string, startMinute: number, endMinute: number }>} items
 * @returns {Map<string, { column: number, columnCount: number }>}
 */
export const layoutDaySegments = (items) => {
  const sorted = [...items].sort(
    (a, b) => a.startMinute - b.startMinute || b.endMinute - a.endMinute,
  );

  const layout = new Map();

  let cluster = [];
  let columnEnds = [];
  let clusterEnd = -Infinity;

  const flushCluster = () => {
    cluster.forEach(({ id, column }) => {
      layout.set(id, { column, columnCount: columnEnds.length });
    });

    cluster = [];
    columnEnds = [];
  };

  sorted.forEach(({ id, startMinute, endMinute }) => {
    if (startMinute >= clusterEnd) {
      flushCluster();
    }

    const freeColumn = columnEnds.findIndex((columnEnd) => columnEnd <= startMinute);
    const column = freeColumn === -1 ? columnEnds.length : freeColumn;

    // 묶음 계산용 지역 배열이라 그 자리에서 고친다
    columnEnds[column] = endMinute;
    cluster.push({ id, column });
    clusterEnd = cluster.length === 1 ? endMinute : Math.max(clusterEnd, endMinute);
  });

  flushCluster();

  return layout;
};

/**
 * 분을 step 단위로 반올림한다.
 *
 * @param {number} minutes
 * @param {number} [step]
 * @returns {number}
 */
export const snapMinutes = (minutes, step = SNAP_MINUTES) => Math.round(minutes / step) * step;
