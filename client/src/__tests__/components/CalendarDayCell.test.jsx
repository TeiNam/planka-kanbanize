/*!
 * CalendarDayCell 컴포넌트 단위 테스트
 *
 * 검증 범위:
 * - 날짜 숫자 및 셀 내부 항목(공휴일 배지 / 일정 / 마감일 카드) 렌더링 (R2.1, R8.1)
 * - all-day 일정: 시각 라벨 없이 제목만 표시 (R7.2)
 * - time-based 일정: 시작~종료 시각 라벨을 함께 표시 (R7.3 / 로컬 타임존 표시 R7.6)
 * - 마감일 카드 클릭 시 onDueDateClick(cardId) 호출 (R8.3)
 *
 * NOTE:
 * - scss 모듈은 Jest 에서 문자열 스텁으로 모킹되어 클래스명이 해석되지 않으므로
 *   일요일/공휴일 빨강(R2.3/R10.3)은 className 단언이 아닌 구조/동작 중심으로 검증한다.
 * - 일정 만들기/수정 팝업은 usePopup(Semantic UI Popup)이라 lib/popup 을 가짜로 바꾼다.
 *   가짜는 usePopup 계약만 흉내 낸다: 트리거를 누르거나 ref.open(params) 를 부르면 Step 자리에
 *   표식을 그리고, 표식에 만들기(defaultDate)인지 수정(event)인지 적는다. 표식에는 입력칸을 하나 둔다.
 *   진짜 Popup 내용은 portal 이지만 React 트리에서는 트리거 쪽 자손이라, 팝업 안 키 입력이
 *   React 이벤트로 바깥 트리거까지 올라간다. 가짜는 DOM 에서도 그 자리에 그려 같은 전파를 낸다.
 *   time-based 시각 라벨은 타임존 의존을 피하기 위해 정확한 값 대신 "HH:MM" 패턴 유무로 검증한다.
 */

import React from 'react';
import { render, fireEvent } from '@testing-library/react';

import CalendarDayCell from '../../components/calendar/CalendarDayCell';
import { CalendarEventKinds } from '../../constants/Enums';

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

    const { event, defaultDate } = { ...stepProps, ...params };

    return ReactModule.createElement(
      ReactModule.Fragment,
      null,
      trigger,
      ReactModule.createElement(
        'div',
        { 'data-testid': 'event-popup' },
        event ? `edit:${event.id}` : `create:${defaultDate}`,
        ReactModule.createElement('input', { 'aria-label': 'popup field' }),
      ),
    );
  });

  return {
    usePopup: () => FakePopup,
  };
});

const baseCell = {
  date: '2026-06-14',
  day: 14,
  inCurrentMonth: true,
  weekdayIndex: 0, // 일요일
};

const renderCell = (props = {}) =>
  render(
    <CalendarDayCell
      cell={baseCell}
      holidays={[]}
      events={[]}
      dueDates={[]}
      language="en"
      // eslint-disable-next-line react/jsx-props-no-spreading
      {...props}
    />,
  );

// "HH:MM" 형태의 시각 라벨 존재 여부 (타임존/로케일 독립적인 패턴 검증)
const TIME_LABEL_PATTERN = /\d{1,2}:\d{2}/;

describe('CalendarDayCell', () => {
  it('날짜 숫자를 렌더링해야 함', () => {
    const { getByText } = renderCell();

    expect(getByText('14')).toBeTruthy();
  });

  it('공휴일 명칭을 렌더링해야 함 (R10.2)', () => {
    const { getByText } = renderCell({
      holidays: [{ date: '2026-06-14', name: 'Memorial Day' }],
    });

    expect(getByText('Memorial Day')).toBeTruthy();
  });

  it('all-day 일정은 시각 라벨 없이 제목만 표시해야 함 (R7.2)', () => {
    const { getByText, container } = renderCell({
      events: [
        {
          id: 'e1',
          name: 'Team Offsite',
          eventKind: CalendarEventKinds.ALL_DAY,
          startAt: '2026-06-14T00:00:00.000Z',
          endAt: '2026-06-14T00:00:00.000Z',
        },
      ],
    });

    expect(getByText('Team Offsite')).toBeTruthy();
    // all-day 는 시각 라벨이 없어야 한다.
    expect(container.textContent).not.toMatch(TIME_LABEL_PATTERN);
  });

  it('time-based 일정은 시작~종료 시각 라벨을 함께 표시해야 함 (R7.3/R7.6)', () => {
    const { getByText, container } = renderCell({
      events: [
        {
          id: 'e2',
          name: 'Standup',
          eventKind: CalendarEventKinds.TIME_BASED,
          startAt: '2026-06-14T09:00:00.000Z',
          endAt: '2026-06-14T10:00:00.000Z',
        },
      ],
    });

    expect(getByText('Standup')).toBeTruthy();
    // time-based 는 "HH:MM" 형태의 시각 라벨이 표시되어야 한다(로컬 타임존 포매팅).
    expect(container.textContent).toMatch(TIME_LABEL_PATTERN);
  });

  it('마감일 카드 이름을 렌더링해야 함 (R8.1)', () => {
    const { getByText } = renderCell({
      dueDates: [{ id: 'c1', name: 'Ship release', dueDate: '2026-06-14T00:00:00.000Z' }],
    });

    expect(getByText('Ship release')).toBeTruthy();
  });

  it('마감일 카드 클릭 시 onDueDateClick 을 cardId 와 함께 호출해야 함 (R8.3)', () => {
    const onDueDateClick = jest.fn();
    const { getByText } = renderCell({
      onDueDateClick,
      dueDates: [{ id: 'c1', name: 'Ship release', dueDate: '2026-06-14T00:00:00.000Z' }],
    });

    fireEvent.click(getByText('Ship release'));

    expect(onDueDateClick).toHaveBeenCalledWith('c1');
  });

  it('마감일 항목의 aria-label·title 에 보드·프로젝트 이름이 붙는다', () => {
    const { getByRole } = renderCell({
      dueDates: [
        {
          id: 'c1',
          name: 'Ship release',
          dueDate: '2026-06-14T00:00:00.000Z',
          contextLabel: 'Alpha / Board A',
        },
      ],
    });

    const item = getByRole('button', { name: 'Alpha / Board A · Ship release' });

    expect(item.getAttribute('title')).toBe('Alpha / Board A · Ship release');
  });

  it('수정할 수 있는 시간 일정은 접근 가능한 이름에 보이는 시각·이름과 보드 이름을 함께 담는다', () => {
    const { getByRole } = renderCell({
      canCreateEvent: false,
      events: [
        {
          id: 'e2',
          name: 'Standup',
          eventKind: CalendarEventKinds.TIME_BASED,
          startAt: '2026-06-14T09:00:00.000Z',
          endAt: '2026-06-14T10:00:00.000Z',
          isEditable: true,
          contextLabel: 'Board A',
        },
      ],
    });

    const accessibleName = getByRole('button').getAttribute('aria-label');

    expect(accessibleName).toMatch(TIME_LABEL_PATTERN);
    expect(accessibleName).toContain('Board A');
    expect(accessibleName).toContain('Standup');
  });

  describe('일정 만들기·수정 팝업', () => {
    const editableEvent = {
      id: 'e1',
      name: 'Team Offsite',
      eventKind: CalendarEventKinds.ALL_DAY,
      startAt: '2026-06-14T00:00:00.000Z',
      endAt: '2026-06-14T00:00:00.000Z',
      isEditable: true,
    };

    const getPopupTexts = (queryAllByTestId) =>
      queryAllByTestId('event-popup').map((popup) => popup.textContent);

    it('빈 칸을 누르면 그 날짜로 만들기 팝업이 뜬다', () => {
      const { getByText, queryAllByTestId } = renderCell();

      fireEvent.click(getByText('14'));

      expect(getPopupTexts(queryAllByTestId)).toEqual(['create:2026-06-14']);
    });

    it('canCreateEvent 가 false 면 빈 칸을 눌러도 만들기 팝업이 뜨지 않는다', () => {
      const { getByText, queryAllByTestId, queryByRole } = renderCell({ canCreateEvent: false });
      const dayNumber = getByText('14');

      fireEvent.click(dayNumber);
      fireEvent.keyDown(dayNumber.parentElement, { key: 'Enter' });

      expect(getPopupTexts(queryAllByTestId)).toEqual([]);
      expect(queryByRole('button')).toBeNull();
    });

    it('isEditable 이 false 인 일정은 눌러도 수정 팝업이 뜨지 않는다', () => {
      const { getByText, queryAllByTestId } = renderCell({
        canCreateEvent: false,
        events: [{ ...editableEvent, isEditable: false }],
      });

      fireEvent.click(getByText('Team Offsite'));

      expect(getPopupTexts(queryAllByTestId)).toEqual([]);
    });

    it('isEditable 인 일정은 누르면 수정 팝업이 뜬다', () => {
      const { getByText, queryAllByTestId } = renderCell({ events: [editableEvent] });

      fireEvent.click(getByText('Team Offsite'));

      expect(getPopupTexts(queryAllByTestId)).toEqual(['edit:e1']);
    });

    it('isEditable 인 일정에서 Enter 를 누르면 만들기가 아니라 수정 팝업이 뜬다', () => {
      const { getByRole, queryAllByTestId } = renderCell({ events: [editableEvent] });

      fireEvent.keyDown(getByRole('button', { name: 'Team Offsite' }), { key: 'Enter' });

      expect(getPopupTexts(queryAllByTestId)).toEqual(['edit:e1']);
    });

    it('수정 팝업 안에서 누른 키는 칸의 만들기로 번지지 않는다', () => {
      const { getByText, getByLabelText, queryAllByTestId } = renderCell({
        events: [editableEvent],
      });

      fireEvent.click(getByText('Team Offsite'));

      // 제목칸에 공백을 칠 수 있어야 한다(기본 동작이 막히지 않는다)
      expect(fireEvent.keyDown(getByLabelText('popup field'), { key: ' ' })).toBe(true);
      fireEvent.keyDown(getByLabelText('popup field'), { key: 'Enter' });

      expect(getPopupTexts(queryAllByTestId)).toEqual(['edit:e1']);
    });
  });
});
