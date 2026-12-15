/*!
 * Copyright (c) 2024 PLANKA Software GmbH
 * Licensed under the Fair Use License: https://github.com/plankanban/planka/blob/master/LICENSE.md
 */

import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import PropTypes from 'prop-types';
import classNames from 'classnames';
import { useTranslation } from 'react-i18next';

import { CalendarEventKinds } from '../../constants/Enums';
import { getAllDayDateKeys, getLocalDateKey, groupByDateKey } from '../../utils/calendar';
import { getTimedSegments, minutesToPx } from '../../utils/calendar-week';
import CalendarDayCell from './CalendarDayCell';
import CalendarWeekDayColumn, { formatHour } from './CalendarWeekDayColumn';

import styles from './CalendarWeekGrid.module.scss';

const MINUTES_PER_HOUR = 60;
const NOW_REFRESH_MS = 60 * 1000;
const LAST_DAY_INDEX = 6;

// 방향키별 날짜·시간 칸 이동량
const DAY_STEPS = { ArrowLeft: -1, ArrowRight: 1 };
const HOUR_STEPS = { ArrowUp: -1, ArrowDown: 1 };

const clamp = (value, min, max) => Math.min(Math.max(value, min), max);

const toUtcDate = (dateKey) => {
  const [year, month, day] = dateKey.split('-').map(Number);

  return new Date(Date.UTC(year, month - 1, day));
};

// 현재 시각을 1분마다 갱신한다(현재 시각 선)
const useNow = () => {
  const [now, setNow] = useState(() => new Date());

  useEffect(() => {
    const intervalId = setInterval(() => setNow(new Date()), NOW_REFRESH_MS);

    return () => clearInterval(intervalId);
  }, []);

  return now;
};

// 주간 그리드(일~토 7열): 요일 머리, 종일 줄(종일 일정·마감일, 월간 칸 재사용), 표시 범위만큼의 시간 칸.
// 시간 칸 영역만 세로로 스크롤하고 요일 머리·종일 줄은 고정한다.
// 키보드: 날짜 열마다 시간 칸 하나가 탭 진입점이고 방향키로 칸을 옮기며 Enter/Space 로 만든다.
const CalendarWeekGrid = React.memo(
  ({
    days,
    calendarEvents,
    dueDatesByDateKey,
    holidaysByDateKey,
    timeRange,
    language,
    canCreateEvent,
    onDueDateClick,
  }) => {
    const [t] = useTranslation();
    const now = useNow();
    const [activeHourIndex, setActiveHourIndex] = useState(0);
    const bodyRef = useRef(null);

    const { startHour, endHour } = timeRange;

    const hours = useMemo(
      () => Array.from({ length: endHour - startHour }, (_, index) => startHour + index),
      [startHour, endHour],
    );

    const dateLabels = useMemo(() => {
      const formatter = new Intl.DateTimeFormat(language, {
        timeZone: 'UTC',
        weekday: 'short',
        month: 'long',
        day: 'numeric',
      });

      return days.map(({ date }) => formatter.format(toUtcDate(date)));
    }, [days, language]);

    const weekdayLabels = useMemo(() => {
      const formatter = new Intl.DateTimeFormat(language, { timeZone: 'UTC', weekday: 'short' });

      return days.map(({ date }) => formatter.format(toUtcDate(date)));
    }, [days, language]);

    // 종일 일정은 월간과 같은 날짜 규칙으로, 시간 일정은 보이는 날마다 나누고 범위로 잘라 둔다
    const { allDayEventsByDateKey, timedItemsByDateKey } = useMemo(() => {
      const dateKeys = days.map(({ date }) => date);
      const allDayEvents = calendarEvents.filter(
        (event) => event.eventKind === CalendarEventKinds.ALL_DAY,
      );
      const timedItems = calendarEvents
        .filter((event) => event.eventKind !== CalendarEventKinds.ALL_DAY)
        .flatMap((event) =>
          getTimedSegments(event, dateKeys, { startHour, endHour }).map((segment) => ({
            event,
            segment,
          })),
        );

      return {
        allDayEventsByDateKey: groupByDateKey(allDayEvents, (event) =>
          getAllDayDateKeys(event.startAt, event.endAt),
        ),
        timedItemsByDateKey: groupByDateKey(timedItems, ({ segment }) => segment.dateKey),
      };
    }, [days, calendarEvents, startHour, endHour]);

    const todayKey = getLocalDateKey(now);
    const nowMinute = now.getHours() * MINUTES_PER_HOUR + now.getMinutes();
    const isNowInRange =
      nowMinute >= startHour * MINUTES_PER_HOUR && nowMinute < endHour * MINUTES_PER_HOUR;
    const nowTop = isNowInRange ? minutesToPx(nowMinute - startHour * MINUTES_PER_HOUR) : null;

    const handleNavigate = useCallback(
      (dayIndex, hourIndex, key) => {
        const nextDayIndex = clamp(dayIndex + (DAY_STEPS[key] || 0), 0, LAST_DAY_INDEX);
        const nextHourIndex = clamp(hourIndex + (HOUR_STEPS[key] || 0), 0, hours.length - 1);

        setActiveHourIndex(nextHourIndex);

        const nextSlot = bodyRef.current.querySelector(
          `[data-slot="${nextDayIndex}-${nextHourIndex}"]`,
        );

        if (nextSlot) {
          nextSlot.focus();
        }
      },
      [hours.length],
    );

    return (
      <div className={styles.grid}>
        <div className={styles.headerRow} role="row">
          <div className={styles.gutter} aria-hidden="true" />
          {weekdayLabels.map((label, index) => (
            <div
              key={days[index].date}
              role="columnheader"
              className={classNames(
                styles.weekdayCell,
                index === 0 && styles.weekdayCellSunday,
                index === LAST_DAY_INDEX && styles.weekdayCellSaturday,
              )}
            >
              {label}
            </div>
          ))}
        </div>

        <div className={styles.allDayRow} role="row" aria-label={t('common.allDay')}>
          <div className={styles.gutterLabel} role="rowheader">
            {t('common.allDay')}
          </div>
          {days.map((cell) => (
            <div key={cell.date} className={styles.allDayCell} role="cell">
              <CalendarDayCell
                cell={cell}
                holidays={holidaysByDateKey[cell.date] || []}
                events={allDayEventsByDateKey[cell.date] || []}
                dueDates={dueDatesByDateKey[cell.date] || []}
                language={language}
                canCreateEvent={canCreateEvent}
                onDueDateClick={onDueDateClick}
              />
            </div>
          ))}
        </div>

        <div className={styles.timeScroll} data-time-scroll>
          <div ref={bodyRef} className={styles.timeBody}>
            <div className={styles.hourLabels} aria-hidden="true">
              {hours.map((hour) => (
                <div key={hour} className={styles.hourLabel}>
                  {formatHour(hour)}
                </div>
              ))}
            </div>

            {days.map((cell, dayIndex) => (
              <CalendarWeekDayColumn
                key={cell.date}
                date={cell.date}
                dateLabel={dateLabels[dayIndex]}
                dayIndex={dayIndex}
                hours={hours}
                timedItems={timedItemsByDateKey[cell.date] || []}
                timeRange={timeRange}
                nowTop={cell.date === todayKey ? nowTop : null}
                activeHourIndex={Math.min(activeHourIndex, hours.length - 1)}
                language={language}
                canCreateEvent={canCreateEvent}
                onNavigate={handleNavigate}
              />
            ))}
          </div>
        </div>
      </div>
    );
  },
);

CalendarWeekGrid.propTypes = {
  /* eslint-disable react/forbid-prop-types */
  days: PropTypes.array.isRequired,
  calendarEvents: PropTypes.array.isRequired,
  dueDatesByDateKey: PropTypes.object.isRequired,
  holidaysByDateKey: PropTypes.object.isRequired,
  /* eslint-enable react/forbid-prop-types */
  timeRange: PropTypes.shape({
    startHour: PropTypes.number.isRequired,
    endHour: PropTypes.number.isRequired,
  }).isRequired,
  language: PropTypes.string.isRequired,
  canCreateEvent: PropTypes.bool.isRequired,
  onDueDateClick: PropTypes.func,
};

CalendarWeekGrid.defaultProps = {
  onDueDateClick: undefined,
};

export default CalendarWeekGrid;
