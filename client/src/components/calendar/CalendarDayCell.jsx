/*!
 * Copyright (c) 2024 PLANKA Software GmbH
 * Licensed under the Fair Use License: https://github.com/plankanban/planka/blob/master/LICENSE.md
 */

import React, { useCallback, useRef } from 'react';
import PropTypes from 'prop-types';
import classNames from 'classnames';

import { usePopup } from '../../lib/popup';
import {
  isSundayColumn,
  isHolidayDate,
  isBlueDayNumber,
  getLocalDateKey,
} from '../../utils/calendar';
import HolidayBadge from './HolidayBadge';
import CalendarEventItem from './CalendarEventItem';
import DueDateItem from './DueDateItem';
import CalendarEventPopup from './CalendarEventPopup';

import styles from './CalendarDayCell.module.scss';

// 월 그리드의 단일 날짜 셀.
// - 날짜 숫자는 일요일이면 항상 빨강(R2.3 / Correctness Property 5), 공휴일이어도 빨강(R10.3).
//   두 조건은 독립적으로 적용되며, 일요일 빨강은 공휴일 여부와 무관하다.
// - 현재 월에 속하지 않는 셀(inCurrentMonth === false)은 흐리게 표시한다.
// - 셀 내부에는 공휴일 배지 → 일정 → 마감일 카드 순으로 항목을 배치한다.
//
// 일정 만들기/수정 팝업(usePopup — 트리거를 감싸 그 자리에 팝업을 띄운다):
//   만들기는 canCreateEvent 일 때만 칸 전체를 트리거로 감싼다(defaultDate=그 날짜).
//   수정은 isEditable 인 일정 항목마다 따로 감싸 event 를 stepProps 로 넘긴다. 팝업 트리거가
//   클릭 전파를 막으므로 일정을 눌러도 칸의 만들기가 함께 뜨지 않는다.
//   마감일 항목 클릭은 onDueDateClick 으로 카드 열기에 위임한다(R8.3).
const CalendarDayCell = React.memo(
  ({ cell, holidays, events, dueDates, language, canCreateEvent, onDueDateClick }) => {
    const { date, day, inCurrentMonth, weekdayIndex } = cell;

    const isSunday = isSundayColumn(weekdayIndex);
    const isHoliday = isHolidayDate(holidays);
    const isToday = date === getLocalDateKey(new Date());

    const EventPopup = usePopup(CalendarEventPopup);
    const createPopupRef = useRef(null);

    // 키보드(Enter/Space)로 칸에서 일정 만들기를 시작한다. 마우스 클릭은 usePopup 트리거가 처리한다.
    // 수정 팝업은 React 트리에서 칸의 자손이라 그 안의 키도 여기로 올라온다 — 칸 자신의 키만 받는다.
    const handleCellKeyDown = useCallback((domEvent) => {
      if (domEvent.target !== domEvent.currentTarget) {
        return;
      }

      if (domEvent.key === 'Enter' || domEvent.key === ' ') {
        domEvent.preventDefault();

        if (createPopupRef.current) {
          createPopupRef.current.open();
        }
      }
    }, []);

    const cellClassName = classNames(styles.cell, !inCurrentMonth && styles.cellOutside);

    const cellContent = (
      <>
        <div
          className={classNames(
            styles.dayNumber,
            isSunday && styles.dayNumberSunday,
            isHoliday && styles.dayNumberHoliday,
            isBlueDayNumber(weekdayIndex, holidays) && styles.dayNumberSaturday,
            isToday && styles.dayNumberToday,
          )}
        >
          {day}
        </div>

        <div className={styles.items}>
          {holidays.map((holiday) => (
            <HolidayBadge key={`holiday-${holiday.date}-${holiday.name}`} name={holiday.name} />
          ))}

          {events.map((calendarEvent) =>
            calendarEvent.isEditable ? (
              <EventPopup key={`event-${calendarEvent.id}`} event={calendarEvent}>
                <CalendarEventItem event={calendarEvent} language={language} />
              </EventPopup>
            ) : (
              <CalendarEventItem
                key={`event-${calendarEvent.id}`}
                event={calendarEvent}
                language={language}
              />
            ),
          )}

          {dueDates.map((card) => (
            <DueDateItem
              key={`due-${card.id}`}
              cardId={card.id}
              name={card.name}
              markerColor={card.markerColor}
              contextLabel={card.contextLabel}
              onClick={onDueDateClick}
            />
          ))}
        </div>
      </>
    );

    if (!canCreateEvent) {
      return <div className={cellClassName}>{cellContent}</div>;
    }

    return (
      <EventPopup ref={createPopupRef} defaultDate={date}>
        <div className={cellClassName} role="button" tabIndex={0} onKeyDown={handleCellKeyDown}>
          {cellContent}
        </div>
      </EventPopup>
    );
  },
);

CalendarDayCell.propTypes = {
  /* eslint-disable react/forbid-prop-types */
  cell: PropTypes.object.isRequired,
  holidays: PropTypes.array.isRequired,
  events: PropTypes.array.isRequired,
  dueDates: PropTypes.array.isRequired,
  /* eslint-enable react/forbid-prop-types */
  language: PropTypes.string.isRequired,
  canCreateEvent: PropTypes.bool,
  onDueDateClick: PropTypes.func,
};

CalendarDayCell.defaultProps = {
  canCreateEvent: true,
  onDueDateClick: undefined,
};

export default CalendarDayCell;
