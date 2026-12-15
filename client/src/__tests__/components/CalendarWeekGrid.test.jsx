/*!
 * CalendarWeekGrid 컴포넌트 단위 테스트
 *
 * - 일정 시각은 현지 Date 로 만들어 시간대와 무관하게 검증한다.
 * - 만들기/수정 팝업은 CalendarDayCell 테스트와 같은 가짜 usePopup 을 쓴다:
 *   트리거를 누르거나 ref.open() 을 부르면 그 자리에 팝업 props 를 JSON 으로 적은 표식을 그린다.
 */

import React from 'react';
import { render, fireEvent, within, act } from '@testing-library/react';

import CalendarWeekGrid from '../../components/calendar/CalendarWeekGrid';
import { CalendarEventKinds } from '../../constants/Enums';
import { getWeekDays } from '../../utils/calendar-week';

jest.mock('react-i18next', () => ({
  useTranslation: () => [(key) => key, { language: 'en' }],
}));

jest.mock('../../lib/popup', () => {
  // eslint-disable-next-line global-require
  const ReactModule = require('react');

  const FakePopup = ReactModule.forwardRef(({ children, ...stepProps }, ref) => {
    const [params, setParams] = ReactModule.useState(null);

    ReactModule.useImperativeHandle(
      ref,
      () => ({
        open: (nextParams = {}) => setParams(nextParams),
      }),
      [],
    );

    const trigger = ReactModule.cloneElement(children, {
      onClick: (domEvent) => {
        domEvent.stopPropagation();
        setParams({});
      },
    });

    if (!params) {
      return trigger;
    }

    const { event, ...rest } = { ...stepProps, ...params };

    return ReactModule.createElement(
      ReactModule.Fragment,
      null,
      trigger,
      ReactModule.createElement(
        'div',
        { 'data-testid': 'event-popup' },
        event ? `edit:${event.id}` : JSON.stringify(rest),
      ),
    );
  });

  return {
    usePopup: () => FakePopup,
  };
});

// 2026-12-13(일) ~ 2026-12-19(토)
const DAYS = getWeekDays('2026-12-15');

const localIso = (day, hour, minute = 0) => new Date(2026, 11, day, hour, minute).toISOString();

const timedEvent = (id, name, day, startHour, endHour, extra = {}) => ({
  id,
  name,
  eventKind: CalendarEventKinds.TIME_BASED,
  startAt: localIso(day, startHour),
  endAt: localIso(day, endHour),
  isEditable: true,
  ...extra,
});

const renderGrid = (props = {}) =>
  render(
    <CalendarWeekGrid
      days={DAYS}
      calendarEvents={[]}
      dueDatesByDateKey={{}}
      holidaysByDateKey={{}}
      timeRange={{ startHour: 9, endHour: 19 }}
      language="en"
      canCreateEvent
      // eslint-disable-next-line react/jsx-props-no-spreading
      {...props}
    />,
  );

describe('CalendarWeekGrid', () => {
  afterEach(() => {
    jest.useRealTimers();
  });

  it('범위만큼 시간 줄을 그린다', () => {
    const { getAllByText } = renderGrid();

    const labels = getAllByText(/^\d{2}:00$/).map((element) => element.textContent);

    expect(labels).toEqual([
      '09:00',
      '10:00',
      '11:00',
      '12:00',
      '13:00',
      '14:00',
      '15:00',
      '16:00',
      '17:00',
      '18:00',
    ]);
  });

  it('시간 일정은 시작 시각 위치에 그린다', () => {
    const { getByText } = renderGrid({
      calendarEvents: [timedEvent('e1', '디자인 리뷰', 16, 10, 11)],
    });

    const block = getByText('디자인 리뷰').closest('[data-testid="timed-block"]');

    expect(block.style.top).toBe(`${((600 - 540) / 60) * 48}px`);
    expect(block.style.height).toBe('48px');
  });

  it('짧은 일정도 30분 높이는 차지한다', () => {
    const { getByText } = renderGrid({
      calendarEvents: [timedEvent('e1', '짧은 회의', 16, 10, 10, { endAt: localIso(16, 10, 10) })],
    });

    expect(getByText('짧은 회의').closest('[data-testid="timed-block"]').style.height).toBe('24px');
  });

  it('겹치는 일정은 나란히 반씩 그린다', () => {
    const { getByText } = renderGrid({
      calendarEvents: [
        timedEvent('e1', '긴 회의', 16, 10, 12),
        timedEvent('e2', '짧은', 16, 11, 12),
      ],
    });

    const first = getByText('긴 회의').closest('[data-testid="timed-block"]');
    const second = getByText('짧은').closest('[data-testid="timed-block"]');

    expect(first.style.left).toBe('0%');
    expect(first.style.width).toBe('50%');
    expect(second.style.left).toBe('50%');
  });

  it('범위 밖 일정은 그리지 않는다', () => {
    const { queryByText } = renderGrid({
      calendarEvents: [timedEvent('e1', '이른 회의', 16, 7, 8)],
    });

    expect(queryByText('이른 회의')).toBeNull();
  });

  it('종일 일정과 마감일은 맨 위 종일 줄에 있다', () => {
    const { getByRole } = renderGrid({
      calendarEvents: [
        {
          id: 'a1',
          name: '보안 점검',
          eventKind: CalendarEventKinds.ALL_DAY,
          startAt: '2026-12-15T00:00:00.000Z',
          endAt: '2026-12-15T00:00:00.000Z',
          isEditable: true,
        },
      ],
      dueDatesByDateKey: { '2026-12-16': [{ id: 'c1', name: '배포 마감' }] },
    });

    const allDayRow = within(getByRole('row', { name: 'common.allDay' }));

    expect(allDayRow.getByText('보안 점검')).toBeTruthy();
    expect(allDayRow.getByText('배포 마감')).toBeTruthy();
  });

  it('빈 시간 칸을 누르면 그 시각 1시간 시간 일정 만들기를 연다', () => {
    const { getByRole, getByTestId } = renderGrid();

    fireEvent.click(getByRole('button', { name: /December 16.*14:00/ }));

    expect(JSON.parse(getByTestId('event-popup').textContent)).toEqual({
      defaultDate: '2026-12-16',
      defaultEventKind: CalendarEventKinds.TIME_BASED,
      defaultStartTime: '14:00',
      defaultEndTime: '15:00',
    });
  });

  it('마지막 시간 칸의 끝은 그날 23:59 다', () => {
    const { getByRole, getByTestId } = renderGrid({ timeRange: { startHour: 20, endHour: 24 } });

    fireEvent.click(getByRole('button', { name: /December 16.*23:00/ }));

    expect(JSON.parse(getByTestId('event-popup').textContent).defaultEndTime).toBe('23:59');
  });

  it('시간 칸은 방향키로 옮기고 Enter 로 만든다', () => {
    const { getByRole, getByTestId } = renderGrid();

    const start = getByRole('button', { name: /December 16.*09:00/ });
    expect(start.tabIndex).toBe(0);

    fireEvent.keyDown(start, { key: 'ArrowDown' });
    const next = getByRole('button', { name: /December 16.*10:00/ });
    expect(document.activeElement).toBe(next);

    fireEvent.keyDown(next, { key: 'ArrowRight' });
    const right = getByRole('button', { name: /December 17.*10:00/ });
    expect(document.activeElement).toBe(right);

    fireEvent.keyDown(right, { key: 'Enter' });
    expect(JSON.parse(getByTestId('event-popup').textContent).defaultStartTime).toBe('10:00');
  });

  it('만들기 권한이 없으면 칸을 눌러도 아무것도 열리지 않는다', () => {
    const { queryByRole, queryByTestId } = renderGrid({ canCreateEvent: false });

    expect(queryByRole('button', { name: /December 16.*14:00/ })).toBeNull();
    expect(queryByTestId('event-popup')).toBeNull();
  });

  it('수정할 수 있는 일정 블록을 누르면 수정 팝업을 연다', () => {
    const { getByText, getByTestId } = renderGrid({
      calendarEvents: [timedEvent('e1', '디자인 리뷰', 16, 10, 11)],
    });

    fireEvent.click(getByText('디자인 리뷰'));

    expect(getByTestId('event-popup').textContent).toBe('edit:e1');
  });

  it('오늘 열에 현재 시각 선이 있다', () => {
    jest.useFakeTimers().setSystemTime(new Date(2026, 11, 15, 12, 0));

    const { getByTestId } = renderGrid({ timeRange: { startHour: 6, endHour: 23 } });

    expect(getByTestId('now-line').style.top).toBe('288px');

    act(() => {
      jest.advanceTimersByTime(60 * 1000);
    });

    expect(getByTestId('now-line').style.top).toBe(`${288 + 48 / 60}px`);
  });

  it('지금이 범위 밖이면 현재 시각 선이 없다', () => {
    jest.useFakeTimers().setSystemTime(new Date(2026, 11, 15, 12, 0));

    const { queryByTestId } = renderGrid({ timeRange: { startHour: 13, endHour: 19 } });

    expect(queryByTestId('now-line')).toBeNull();
  });
});
