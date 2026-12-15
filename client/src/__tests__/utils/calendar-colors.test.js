/*!
 * 캘린더 범주 색 배정 테스트
 * 색은 필터를 거치기 전 전체 목록의 순서로 정해, 필터를 바꿔도 남은 것의 색이 바뀌지 않는다
 */

import {
  CALENDAR_FALLBACK_COLOR,
  CALENDAR_SERIES_COLORS,
  assignSeriesColors,
} from '../../utils/calendar-colors';

describe('assignSeriesColors', () => {
  it('목록 순서대로 팔레트 색을 매긴다', () => {
    expect(assignSeriesColors(['b1', 'b2', 'b3'])).toEqual({
      b1: CALENDAR_SERIES_COLORS[0],
      b2: CALENDAR_SERIES_COLORS[1],
      b3: CALENDAR_SERIES_COLORS[2],
    });
  });

  it('같은 입력이면 같은 결과다', () => {
    const ids = ['p1', 'p2'];

    expect(assignSeriesColors(ids)).toEqual(assignSeriesColors([...ids]));
  });

  it('팔레트를 넘는 것은 회색이다', () => {
    const ids = Array.from(
      { length: CALENDAR_SERIES_COLORS.length + 2 },
      (_, index) => `p${index}`,
    );
    const colors = assignSeriesColors(ids);

    expect(colors[`p${CALENDAR_SERIES_COLORS.length - 1}`]).toBe(CALENDAR_SERIES_COLORS.at(-1));
    expect(colors[`p${CALENDAR_SERIES_COLORS.length}`]).toBe(CALENDAR_FALLBACK_COLOR);
    expect(colors[`p${CALENDAR_SERIES_COLORS.length + 1}`]).toBe(CALENDAR_FALLBACK_COLOR);
  });

  it('팔레트는 서로 다른 8색이고 회색과도 다르다', () => {
    expect(CALENDAR_SERIES_COLORS).toHaveLength(8);
    expect(new Set([...CALENDAR_SERIES_COLORS, CALENDAR_FALLBACK_COLOR]).size).toBe(9);
  });
});
