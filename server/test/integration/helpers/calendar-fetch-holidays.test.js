const { expect } = require('chai');

// 공휴일 헬퍼: @hyunbinseo/holidays-kr 데이터를 요청한 연·월의 [{ date, name }] 로 돌려주는지 검증
describe('helpers/calendar/fetch-holidays', () => {
  const fetchHolidays = (year, month) => sails.helpers.calendar.fetchHolidays.with({ year, month });

  it('요청한 월의 공휴일만 [{ date, name }] 로 반환해야 함', async () => {
    const holidays = await fetchHolidays(2026, 5);

    expect(holidays.every(({ date }) => date.startsWith('2026-05-'))).to.equal(true);
    expect(holidays).to.deep.include({ date: '2026-05-05', name: '어린이날' });
    // 대체공휴일도 포함돼야 한다 (부처님 오신 날 5/24 일요일 → 5/25)
    expect(holidays.map(({ date }) => date)).to.include('2026-05-25');
  });

  it('규칙으로 계산할 수 없는 임시공휴일도 포함해야 함', async () => {
    const holidays = await fetchHolidays(2025, 1);

    expect(holidays.map(({ date }) => date)).to.include('2025-01-27');
  });

  it('같은 날 공휴일이 둘이면 항목도 둘이어야 함', async () => {
    const holidays = await fetchHolidays(2025, 5);

    expect(holidays.filter(({ date }) => date === '2025-05-05')).to.have.lengthOf(2);
  });

  it('데이터가 없는 연도는 빈 배열을 반환해야 함', async () => {
    expect(await fetchHolidays(2100, 1)).to.deep.equal([]);
  });
});
