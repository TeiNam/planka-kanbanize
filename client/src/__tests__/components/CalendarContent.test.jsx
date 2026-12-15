/*!
 * CalendarContent 단위 테스트
 * 데이터를 props 로 받아 그리는지, 보이는 기간(앞뒤 하루 넓힘)을 알리는지,
 * 공휴일을 프로젝트 없이 받는지 검증한다. 오늘은 2026-12-15 로 고정한다.
 */

import React from 'react';
import { render, screen, fireEvent, within } from '@testing-library/react';

import api from '../../api';
import { back, push } from '../../lib/redux-router';
import CalendarContent from '../../components/calendar/CalendarContent';

let mockState;
const mockDispatch = jest.fn();

jest.mock('react-redux', () => ({
  useSelector: (selector) => selector(mockState),
  useDispatch: () => mockDispatch,
}));

jest.mock('react-i18next', () => ({
  useTranslation: () => [
    (key, options) => (options && options.defaultValue) || key,
    { language: 'en' },
  ],
}));

jest.mock('../../selectors', () => ({
  __esModule: true,
  default: {
    selectAccessToken: (state) => state.accessToken,
    selectCurrentUser: (state) => state.user,
  },
}));

jest.mock('../../api', () => ({
  __esModule: true,
  default: {
    fetchHolidays: jest.fn(),
  },
}));

jest.mock('../../lib/popup', () => {
  // eslint-disable-next-line global-require
  const ReactModule = require('react');

  return {
    usePopup: () => ReactModule.forwardRef(({ children }) => children),
  };
});

const renderContent = (props = {}, { user = { defaultCalendarView: 'month' } } = {}) => {
  mockState = { accessToken: 'token', user };

  return render(
    // eslint-disable-next-line react/jsx-props-no-spreading
    <CalendarContent calendarEvents={[]} dueDateCards={[]} {...props} />,
  );
};

describe('CalendarContent', () => {
  beforeEach(() => {
    jest.useFakeTimers({ now: new Date(2026, 11, 15, 12, 0, 0) });
    // 응답을 끝내지 않아 상태 갱신이 테스트 밖에서 일어나지 않게 한다.
    api.fetchHolidays.mockReset().mockReturnValue(new Promise(() => {}));
  });

  afterEach(() => {
    jest.useRealTimers();
  });

  it('넘겨받은 마감일을 그 날짜 칸에 그린다', () => {
    renderContent({
      dueDateCards: [{ id: 'c1', name: 'Ship release', dueDate: '2026-12-10T00:00:00.000Z' }],
    });

    expect(screen.getByText('Ship release')).toBeTruthy();
  });

  it('마감일은 카드에 보이는 현지 날짜 칸에 그린다', () => {
    // 현지 자정 직후·직전 — UTC 날짜로 묶으면 UTC 보다 앞선(뒤진) 시간대에서 하루 옆 칸에 놓인다.
    // UTC 시간대에서는 두 경우 모두 같은 날이라 이 테스트가 구분하지 못한다.
    renderContent({
      dueDateCards: [
        { id: 'c1', name: 'Early due', dueDate: new Date(2026, 11, 10, 0, 30).toISOString() },
        { id: 'c2', name: 'Late due', dueDate: new Date(2026, 11, 10, 23, 30).toISOString() },
      ],
    });

    const cell = screen.getByText('10').parentElement;

    expect(within(cell).getByText('Early due')).toBeTruthy();
    expect(within(cell).getByText('Late due')).toBeTruthy();
  });

  it('처음 그릴 때 앞뒤 하루를 넓힌 기간을 알린다', () => {
    const onVisibleRangeChange = jest.fn();

    renderContent({ onVisibleRangeChange });

    expect(onVisibleRangeChange).toHaveBeenCalledTimes(1);
    expect(onVisibleRangeChange).toHaveBeenLastCalledWith({
      startDate: '2026-11-28',
      endDate: '2027-01-03',
    });
  });

  it('다음 달로 넘기면 새 기간을 알린다', () => {
    const onVisibleRangeChange = jest.fn();

    renderContent({ onVisibleRangeChange });
    fireEvent.click(screen.getByRole('button', { name: 'Next' }));

    expect(onVisibleRangeChange).toHaveBeenCalledTimes(2);
    expect(onVisibleRangeChange).toHaveBeenLastCalledWith({
      startDate: '2026-12-26',
      endDate: '2027-02-07',
    });
  });

  it('공휴일은 프로젝트 없이 /holidays 로 받는다', () => {
    renderContent();

    expect(api.fetchHolidays).toHaveBeenCalledTimes(1);
    expect(api.fetchHolidays.mock.calls[0][0]).toEqual({ year: 2026, month: 12 });
  });

  describe('제목 줄과 닫기', () => {
    beforeEach(() => {
      mockDispatch.mockClear();
      window.history.replaceState(null, '');
    });

    it('제목을 받으면 어느 캘린더인지 제목과 범위 요약을 보인다', () => {
      renderContent({ title: 'Global calendar', summary: '3 projects', closePath: '/' });

      expect(screen.getByRole('heading', { level: 1, name: /Global calendar/ })).toBeTruthy();
      expect(screen.getByText('3 projects')).toBeTruthy();
    });

    it('제목이 없으면(보드 캘린더) 제목 줄도 닫기 버튼도 없다', () => {
      renderContent();

      expect(screen.queryByRole('heading', { level: 1 })).toBeNull();
      expect(screen.queryByRole('button', { name: 'action.closeCalendar' })).toBeNull();
    });

    it('앱 안에서 들어왔으면 닫기는 직전 화면으로 돌아간다', () => {
      // history v5 가 앱 안에서 쌓은 위치 번호(idx)를 남긴다 — 0 보다 크면 돌아갈 앱 화면이 있다.
      window.history.replaceState({ idx: 2 }, '');
      renderContent({ title: 'Global calendar', closePath: '/fallback' });

      fireEvent.click(screen.getByRole('button', { name: 'action.closeCalendar' }));

      expect(mockDispatch).toHaveBeenCalledWith(back());
    });

    it('주소로 바로 들어왔으면 닫기는 정해 둔 화면으로 간다', () => {
      window.history.replaceState({ idx: 0 }, '');
      renderContent({ title: 'Global calendar', closePath: '/fallback' });

      fireEvent.click(screen.getByRole('button', { name: 'action.closeCalendar' }));

      expect(mockDispatch).toHaveBeenCalledWith(push('/fallback'));
    });
  });

  describe('월간·주간', () => {
    const renderWeek = (props = {}) =>
      renderContent(props, { user: { defaultCalendarView: 'week' } });

    it('기본 보기가 주간이면 이번 주로 연다', () => {
      const onVisibleRangeChange = jest.fn();

      renderWeek({ onVisibleRangeChange });

      expect(onVisibleRangeChange).toHaveBeenLastCalledWith({
        startDate: '2026-12-12',
        endDate: '2026-12-20',
      });
    });

    it('주간에서 다음을 누르면 한 주 뒤', () => {
      const onVisibleRangeChange = jest.fn();

      renderWeek({ onVisibleRangeChange });
      fireEvent.click(screen.getByRole('button', { name: 'Next' }));

      expect(onVisibleRangeChange).toHaveBeenLastCalledWith({
        startDate: '2026-12-19',
        endDate: '2026-12-27',
      });
    });

    it('월간↔주간 전환은 기준 날짜를 지킨다', () => {
      const onVisibleRangeChange = jest.fn();

      renderContent({ onVisibleRangeChange });
      fireEvent.click(screen.getByRole('button', { name: 'Next' }));
      fireEvent.click(screen.getByRole('button', { name: 'common.weekView' }));

      expect(onVisibleRangeChange).toHaveBeenLastCalledWith({
        startDate: '2026-12-26',
        endDate: '2027-01-03',
      });

      fireEvent.click(screen.getByRole('button', { name: 'common.monthView' }));

      expect(onVisibleRangeChange).toHaveBeenLastCalledWith({
        startDate: '2026-12-26',
        endDate: '2027-02-07',
      });
    });

    it('해를 넘는 주는 두 달 공휴일을 받는다', () => {
      renderContent();
      fireEvent.click(screen.getByRole('button', { name: 'Next' }));
      api.fetchHolidays.mockClear();
      fireEvent.click(screen.getByRole('button', { name: 'common.weekView' }));

      const requested = api.fetchHolidays.mock.calls.map(([params]) => params);

      expect(requested).toEqual(
        expect.arrayContaining([
          { year: 2026, month: 12 },
          { year: 2027, month: 1 },
        ]),
      );
    });

    it('전환 버튼은 눌림 상태를 알린다', () => {
      renderWeek();

      expect(screen.getByRole('button', { name: 'common.weekView', pressed: true })).toBeTruthy();
      expect(screen.getByRole('button', { name: 'common.monthView', pressed: false })).toBeTruthy();
    });

    it('주간 제목은 그 주의 날짜 범위다', () => {
      renderWeek();

      expect(screen.getByRole('heading', { level: 2 }).textContent).toMatch(/13.*19/);
    });
  });
});
