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
