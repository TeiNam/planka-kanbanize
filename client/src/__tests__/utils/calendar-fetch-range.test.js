/*!
 * 캘린더 조회 기간 테스트
 * 서버는 UTC 날짜로 거르므로, 시간대 차이로 그리드 첫날·끝날 칸에 들어갈 일정이 빠지지 않게 앞뒤로 하루씩 넓힌다
 */

import { generateMonthGrid, getCalendarFetchRange } from '../../utils/calendar';

describe('getCalendarFetchRange', () => {
  it('5주 그리드(2026년 12월)는 첫 칸 하루 전부터 끝 칸 하루 뒤까지다', () => {
    // 그리드: 2026-11-29(일) ~ 2027-01-02(토)
    expect(getCalendarFetchRange(generateMonthGrid(2026, 11))).toEqual({
      startDate: '2026-11-28',
      endDate: '2027-01-03',
    });
  });

  it('6주 그리드(2026년 8월)도 끝 칸을 기준으로 넓힌다', () => {
    // 그리드: 2026-07-26(일) ~ 2026-09-05(토)
    expect(getCalendarFetchRange(generateMonthGrid(2026, 7))).toEqual({
      startDate: '2026-07-25',
      endDate: '2026-09-06',
    });
  });
});
