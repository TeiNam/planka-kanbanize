/*!
 * 주간 보기 계산 단위 테스트 — 표시 시간 범위
 */

import {
  DEFAULT_TIME_RANGE,
  getProjectTimeRange,
  mergeTimeRanges,
} from '../../utils/calendar-week';

describe('표시 시간 범위', () => {
  it('기본 범위는 06–23 이다', () => {
    expect(DEFAULT_TIME_RANGE).toEqual({ startHour: 6, endHour: 23 });
  });

  it('프로젝트 값을 범위로 읽는다', () => {
    expect(getProjectTimeRange({ calendarStartHour: 9, calendarEndHour: 19 })).toEqual({
      startHour: 9,
      endHour: 19,
    });
  });

  it('값이 없거나 규칙을 어기면 기본 범위다', () => {
    expect(getProjectTimeRange({})).toEqual(DEFAULT_TIME_RANGE);
    expect(getProjectTimeRange(undefined)).toEqual(DEFAULT_TIME_RANGE);
    expect(getProjectTimeRange({ calendarStartHour: 20, calendarEndHour: 10 })).toEqual(
      DEFAULT_TIME_RANGE,
    );
    expect(getProjectTimeRange({ calendarStartHour: -1, calendarEndHour: 25 })).toEqual(
      DEFAULT_TIME_RANGE,
    );
  });

  it('여러 범위는 가장 이른 시작부터 가장 늦은 끝까지 합친다', () => {
    expect(
      mergeTimeRanges([
        { startHour: 9, endHour: 19 },
        { startHour: 6, endHour: 23 },
      ]),
    ).toEqual({ startHour: 6, endHour: 23 });
    expect(
      mergeTimeRanges([
        { startHour: 9, endHour: 19 },
        { startHour: 8, endHour: 18 },
      ]),
    ).toEqual({ startHour: 8, endHour: 19 });
  });

  it('합칠 범위가 없으면 기본 범위다', () => {
    expect(mergeTimeRanges([])).toEqual(DEFAULT_TIME_RANGE);
  });
});
