/*!
 * CalendarToolbar 제목 테스트 — 주간 제목이 해를 넘을 때 연도를 두 번 쓰지 않는다
 */

import React from 'react';
import { render } from '@testing-library/react';

import CalendarToolbar from '../../components/calendar/CalendarToolbar';
import { CalendarViews } from '../../constants/Enums';
import { getWeekDays } from '../../utils/calendar-week';

jest.mock('react-i18next', () => ({
  useTranslation: () => [(key) => key, { language: 'en' }],
}));

const renderToolbar = (anchorDateKey) =>
  render(
    <CalendarToolbar
      view={CalendarViews.WEEK}
      year={2026}
      month={11}
      weekDays={getWeekDays(anchorDateKey)}
      onPrev={jest.fn()}
      onNext={jest.fn()}
      onToday={jest.fn()}
      onViewChange={jest.fn()}
    />,
  );

describe('CalendarToolbar 주간 제목', () => {
  it('해를 넘는 주는 연도를 범위 안에만 한 번씩 쓴다', () => {
    const { container } = renderToolbar('2026-12-30');

    expect(container.textContent.match(/2026/g)).toHaveLength(1);
    expect(container.textContent).toMatch(/2027/);
  });

  it('같은 해의 주는 연도를 따로 쓴다', () => {
    const { container } = renderToolbar('2026-12-16');

    expect(container.textContent.match(/2026/g)).toHaveLength(1);
  });
});
