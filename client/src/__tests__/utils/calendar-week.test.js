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

describe('주간 날짜와 시간 일정 나누기', () => {
  // eslint-disable-next-line global-require
  const week = require('../../utils/calendar-week');

  const RANGE = { startHour: 6, endHour: 23 };
  const at = (day, hour, minute = 0) => new Date(2026, 11, day, hour, minute).toISOString();

  it('기준 날짜가 든 일요일~토요일 7일을 낸다', () => {
    const days = week.getWeekDays('2026-12-16');

    expect(days).toHaveLength(7);
    expect(days[0]).toEqual({ date: '2026-12-13', day: 13, inCurrentMonth: true, weekdayIndex: 0 });
    expect(days[6].date).toBe('2026-12-19');
  });

  it('해를 넘는 주도 일요일부터다', () => {
    const days = week.getWeekDays('2027-01-01');

    expect(days[0].date).toBe('2026-12-27');
    expect(days[6].date).toBe('2027-01-02');
  });

  it('날짜 키를 일 단위로 옮긴다', () => {
    expect(week.shiftDateKeyByDays('2026-12-31', 1)).toBe('2027-01-01');
    expect(week.shiftDateKeyByDays('2026-12-13', -7)).toBe('2026-12-06');
  });

  const DAYS = ['2026-12-15', '2026-12-16'];

  it('범위 안 일정은 그 시각 그대로다', () => {
    expect(
      week.getTimedSegments({ startAt: at(15, 10), endAt: at(15, 11, 30) }, DAYS, RANGE),
    ).toEqual([{ dateKey: '2026-12-15', startMinute: 600, endMinute: 690, isClipped: false }]);
  });

  it('범위 시작·끝과 정확히 같은 일정은 잘리지 않는다', () => {
    expect(week.getTimedSegments({ startAt: at(15, 6), endAt: at(15, 23) }, DAYS, RANGE)).toEqual([
      { dateKey: '2026-12-15', startMinute: 360, endMinute: 1380, isClipped: false },
    ]);
  });

  it('범위에 걸친 일정은 보이는 부분만 낸다', () => {
    expect(
      week.getTimedSegments({ startAt: at(15, 5, 30), endAt: at(15, 10) }, DAYS, RANGE),
    ).toEqual([{ dateKey: '2026-12-15', startMinute: 360, endMinute: 600, isClipped: true }]);
  });

  it('길이 0 인 일정도 범위 안이면 낸다', () => {
    expect(week.getTimedSegments({ startAt: at(15, 10), endAt: at(15, 10) }, DAYS, RANGE)).toEqual([
      { dateKey: '2026-12-15', startMinute: 600, endMinute: 600, isClipped: false },
    ]);
  });

  it('범위 밖 일정은 내지 않는다', () => {
    expect(week.getTimedSegments({ startAt: at(15, 4), endAt: at(15, 5) }, DAYS, RANGE)).toEqual(
      [],
    );
  });

  it('자정을 넘는 일정은 날마다 나뉜다', () => {
    expect(week.getTimedSegments({ startAt: at(15, 22), endAt: at(16, 7) }, DAYS, RANGE)).toEqual([
      { dateKey: '2026-12-15', startMinute: 1320, endMinute: 1380, isClipped: true },
      { dateKey: '2026-12-16', startMinute: 360, endMinute: 420, isClipped: true },
    ]);
  });

  it('보이는 주 밖의 날 부분은 내지 않는다', () => {
    expect(week.getTimedSegments({ startAt: at(14, 22), endAt: at(15, 7) }, DAYS, RANGE)).toEqual([
      { dateKey: '2026-12-15', startMinute: 360, endMinute: 420, isClipped: true },
    ]);
  });
});

describe('겹침 배치와 끌기 맞춤', () => {
  // eslint-disable-next-line global-require
  const week = require('../../utils/calendar-week');

  it('사슬처럼 겹치는 일정은 한 묶음으로 열을 나눈다', () => {
    const layout = week.layoutDaySegments([
      { id: 'a', startMinute: 540, endMinute: 600 },
      { id: 'b', startMinute: 570, endMinute: 660 },
      { id: 'c', startMinute: 630, endMinute: 720 },
    ]);

    expect(layout.get('a')).toEqual({ column: 0, columnCount: 2 });
    expect(layout.get('b')).toEqual({ column: 1, columnCount: 2 });
    expect(layout.get('c')).toEqual({ column: 0, columnCount: 2 });
  });

  it('같은 시각에 시작하면 긴 일정이 왼쪽이다', () => {
    const layout = week.layoutDaySegments([
      { id: 'short', startMinute: 540, endMinute: 570 },
      { id: 'long', startMinute: 540, endMinute: 660 },
    ]);

    expect(layout.get('long').column).toBe(0);
    expect(layout.get('short').column).toBe(1);
  });

  it('안 겹치는 일정은 각자 한 열이다', () => {
    const layout = week.layoutDaySegments([
      { id: 'a', startMinute: 540, endMinute: 600 },
      { id: 'b', startMinute: 600, endMinute: 660 },
    ]);

    expect(layout.get('a')).toEqual({ column: 0, columnCount: 1 });
    expect(layout.get('b')).toEqual({ column: 0, columnCount: 1 });
  });

  it('15분 단위로 반올림한다', () => {
    expect(week.snapMinutes(607)).toBe(600);
    expect(week.snapMinutes(608)).toBe(615);
  });
});

describe('끌어 옮기기·늘이기', () => {
  // eslint-disable-next-line global-require
  const week = require('../../utils/calendar-week');

  const range = { startHour: 6, endHour: 23 };
  const at = (day, hour, minute = 0) => new Date(2026, 11, day, hour, minute).toISOString();

  it('날짜와 시각을 함께 옮기고 길이는 그대로 둔다', () => {
    expect(
      week.moveTimedEvent(
        { startAt: at(16, 10), endAt: at(16, 11) },
        { dayDelta: 1, minuteDelta: 45 },
        range,
      ),
    ).toEqual({ startAt: at(17, 10, 45), endAt: at(17, 11, 45) });
  });

  it('옮긴 시각은 15분 단위로 맞춘다', () => {
    expect(
      week.moveTimedEvent(
        { startAt: at(16, 10), endAt: at(16, 11) },
        { dayDelta: 0, minuteDelta: 37 },
        range,
      ),
    ).toEqual({ startAt: at(16, 10, 30), endAt: at(16, 11, 30) });
  });

  it('범위 끝을 넘기면 끝에 붙인다', () => {
    expect(
      week.moveTimedEvent(
        { startAt: at(16, 22), endAt: at(16, 23) },
        { dayDelta: 0, minuteDelta: 60 },
        range,
      ),
    ).toEqual({ startAt: at(16, 22), endAt: at(16, 23) });
  });

  it('범위 시작보다 앞으로 옮기면 시작에 붙인다', () => {
    expect(
      week.moveTimedEvent(
        { startAt: at(16, 7), endAt: at(16, 8) },
        { dayDelta: 0, minuteDelta: -180 },
        range,
      ),
    ).toEqual({ startAt: at(16, 6), endAt: at(16, 7) });
  });

  it('범위보다 긴 일정은 옮길 수 없다', () => {
    expect(
      week.moveTimedEvent(
        { startAt: at(16, 9), endAt: at(16, 20) },
        { dayDelta: 0, minuteDelta: 15 },
        { startHour: 9, endHour: 19 },
      ),
    ).toBeNull();
  });

  it('줄이면 최소 15분에서 멈춘다', () => {
    expect(week.resizeTimedEvent({ startAt: at(16, 10), endAt: at(16, 11) }, -60, range)).toEqual({
      startAt: at(16, 10),
      endAt: at(16, 10, 15),
    });
  });

  it('맞춤 결과 이동량이 0 이면 늘이기는 그대로다', () => {
    const zero = { startAt: at(16, 10), endAt: at(16, 10) };

    expect(week.resizeTimedEvent(zero, 5, range)).toEqual(zero);
  });

  it('범위 끝에 붙은 짧은 일정은 최소 길이 때문에 범위를 넘지 않는다', () => {
    const short = { startAt: at(16, 22, 50), endAt: at(16, 23) };

    expect(week.resizeTimedEvent(short, 30, range)).toEqual(short);
  });

  it('범위 끝이 24시여도 옮긴 일정은 그날 안에서 시작한다', () => {
    const lateZero = { startAt: at(19, 23, 45), endAt: at(19, 23, 45) };

    expect(
      week.moveTimedEvent(
        lateZero,
        { dayDelta: 0, minuteDelta: 15 },
        { startHour: 0, endHour: 24 },
      ),
    ).toEqual(lateZero);
  });

  it('늘이면 범위 끝에서 멈춘다', () => {
    expect(week.resizeTimedEvent({ startAt: at(16, 10), endAt: at(16, 11) }, 1000, range)).toEqual({
      startAt: at(16, 10),
      endAt: at(16, 23),
    });
  });
});
