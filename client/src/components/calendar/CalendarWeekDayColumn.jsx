/*!
 * Copyright (c) 2024 PLANKA Software GmbH
 * Licensed under the Fair Use License: https://github.com/plankanban/planka/blob/master/LICENSE.md
 */

import React, { useCallback, useMemo, useRef } from 'react';
import PropTypes from 'prop-types';

import { usePopup } from '../../lib/popup';
import { CalendarEventKinds } from '../../constants/Enums';
import { MIN_BLOCK_MINUTES, layoutDaySegments } from '../../utils/calendar-week';
import CalendarTimedBlock from './CalendarTimedBlock';
import CalendarEventPopup from './CalendarEventPopup';

import styles from './CalendarWeekGrid.module.scss';

const NAVIGATION_KEYS = ['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight'];

const pad2 = (value) => String(value).padStart(2, '0');

export const formatHour = (hour) => `${pad2(hour)}:00`;

// 마지막 칸(23시)에서 만든 일정도 그날 안에서 끝나게 24:00 대신 23:59 로 둔다
const formatSlotEnd = (hour) => (hour + 1 === 24 ? '23:59' : formatHour(hour + 1));

// 빈 시간 칸 하나. 누르거나 Enter/Space 로 그 시각 1시간짜리 시간 일정 만들기를 연다.
// 방향키는 onNavigate 로 그리드에 넘겨 칸 사이를 옮긴다(roving tabindex).
const HourSlot = React.memo(
  ({ EventPopup, date, label, dayIndex, hourIndex, hour, isTabStop, onNavigate }) => {
    const popupRef = useRef(null);

    // 만들기 팝업은 React 트리에서 칸의 자손이라 그 안의 키도 올라온다 — 칸 자신의 키만 받는다.
    const handleKeyDown = useCallback(
      (domEvent) => {
        if (domEvent.target !== domEvent.currentTarget) {
          return;
        }

        if (domEvent.key === 'Enter' || domEvent.key === ' ') {
          domEvent.preventDefault();
          popupRef.current.open();
          return;
        }

        if (NAVIGATION_KEYS.includes(domEvent.key)) {
          domEvent.preventDefault();
          onNavigate(dayIndex, hourIndex, domEvent.key);
        }
      },
      [dayIndex, hourIndex, onNavigate],
    );

    return (
      <EventPopup
        ref={popupRef}
        defaultDate={date}
        defaultEventKind={CalendarEventKinds.TIME_BASED}
        defaultStartTime={formatHour(hour)}
        defaultEndTime={formatSlotEnd(hour)}
      >
        <div
          className={styles.slot}
          role="button"
          tabIndex={isTabStop ? 0 : -1}
          aria-label={label}
          data-slot={`${dayIndex}-${hourIndex}`}
          onKeyDown={handleKeyDown}
        />
      </EventPopup>
    );
  },
);

HourSlot.propTypes = {
  EventPopup: PropTypes.elementType.isRequired,
  date: PropTypes.string.isRequired,
  label: PropTypes.string.isRequired,
  dayIndex: PropTypes.number.isRequired,
  hourIndex: PropTypes.number.isRequired,
  hour: PropTypes.number.isRequired,
  isTabStop: PropTypes.bool.isRequired,
  onNavigate: PropTypes.func.isRequired,
};

// 주간 시간 칸의 하루 열: 시간 칸, 시간 일정 블록, (오늘이면) 현재 시각 선.
const CalendarWeekDayColumn = React.memo(
  ({
    date,
    dateLabel,
    dayIndex,
    hours,
    timedItems,
    timeRange,
    nowTop,
    activeHourIndex,
    language,
    canCreateEvent,
    onNavigate,
  }) => {
    const EventPopup = usePopup(CalendarEventPopup);

    // 짧은 일정도 최소 높이만큼 그려지므로 겹침도 그 높이로 판단한다(블록이 포개지지 않게)
    const layout = useMemo(
      () =>
        layoutDaySegments(
          timedItems.map(({ event, segment }) => ({
            id: event.id,
            startMinute: segment.startMinute,
            endMinute: Math.max(segment.endMinute, segment.startMinute + MIN_BLOCK_MINUTES),
          })),
        ),
      [timedItems],
    );

    return (
      <div className={styles.dayColumn} role="group" aria-label={dateLabel}>
        {hours.map((hour, hourIndex) =>
          canCreateEvent ? (
            <HourSlot
              key={hour}
              EventPopup={EventPopup}
              date={date}
              label={`${dateLabel} ${formatHour(hour)}`}
              dayIndex={dayIndex}
              hourIndex={hourIndex}
              hour={hour}
              isTabStop={hourIndex === activeHourIndex}
              onNavigate={onNavigate}
            />
          ) : (
            <div key={hour} className={styles.slot} />
          ),
        )}

        {timedItems.map(({ event, segment }) => (
          <CalendarTimedBlock
            key={event.id}
            event={event}
            segment={segment}
            layout={layout.get(event.id)}
            dayIndex={dayIndex}
            timeRange={timeRange}
            language={language}
          />
        ))}

        {nowTop !== null && (
          <div data-testid="now-line" className={styles.nowLine} style={{ top: `${nowTop}px` }} />
        )}
      </div>
    );
  },
);

CalendarWeekDayColumn.propTypes = {
  date: PropTypes.string.isRequired,
  dateLabel: PropTypes.string.isRequired,
  dayIndex: PropTypes.number.isRequired,
  hours: PropTypes.arrayOf(PropTypes.number).isRequired,
  /* eslint-disable-next-line react/forbid-prop-types */
  timedItems: PropTypes.array.isRequired,
  timeRange: PropTypes.shape({
    startHour: PropTypes.number.isRequired,
    endHour: PropTypes.number.isRequired,
  }).isRequired,
  nowTop: PropTypes.number,
  activeHourIndex: PropTypes.number.isRequired,
  language: PropTypes.string.isRequired,
  canCreateEvent: PropTypes.bool.isRequired,
  onNavigate: PropTypes.func.isRequired,
};

CalendarWeekDayColumn.defaultProps = {
  nowTop: null,
};

export default CalendarWeekDayColumn;
