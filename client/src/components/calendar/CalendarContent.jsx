/*!
 * Copyright (c) 2024 PLANKA Software GmbH
 * Licensed under the Fair Use License: https://github.com/plankanban/planka/blob/master/LICENSE.md
 */

import React, { useCallback, useEffect, useMemo } from 'react';
import PropTypes from 'prop-types';
import { useDispatch, useSelector } from 'react-redux';
import { useTranslation } from 'react-i18next';
import { Message } from 'semantic-ui-react';

import selectors from '../../selectors';
import Paths from '../../constants/Paths';
import { push } from '../../lib/redux-router';
import { CalendarEventKinds, CalendarViews } from '../../constants/Enums';
import { DEFAULT_TIME_RANGE } from '../../utils/calendar-week';
import {
  getAllDayDateKeys,
  getLocalDateKey,
  groupByDateKey,
  getCalendarFetchRange,
} from '../../utils/calendar';
import CalendarScopeHeader from './CalendarScopeHeader';
import CalendarToolbar from './CalendarToolbar';
import CalendarGrid from './CalendarGrid';
import CalendarWeekGrid from './CalendarWeekGrid';
import useCalendarHolidays from './useCalendarHolidays';
import useCalendarNavigation from './useCalendarNavigation';

import styles from './CalendarContent.module.scss';

// 세 캘린더(보드·프로젝트·전체)가 함께 쓰는 달력 화면. 일정·마감일과 만들기 허용 여부는 props 로
// 받는다. onVisibleRangeChange 는 처음 그릴 때와 달이 바뀔 때(그리고 콜백이 바뀔 때) 보이는
// 그리드의 앞뒤 하루를 넓힌 기간을 알린다 — 부모는 useCallback 으로 넘겨야 한다.
// children(필터 칩 등)은 툴바 아래에 놓고, warning 은 공휴일 경고와 같은 모양의 막지 않는 경고다.
// 둘 다 종이 안에 두어야 화면 높이에 맞춘 그리드가 넘치지 않는다.
// title 을 넘기면(전체·프로젝트) 툴바 위에 범위 제목 줄과 닫기(closePath 로 대체 이동)를 둔다.
const CalendarContent = React.memo(
  ({
    calendarEvents,
    dueDateCards,
    canCreateEvent,
    warning,
    title,
    summary,
    closePath,
    timeRange,
    onVisibleRangeChange,
    children,
  }) => {
    const [t, { language }] = useTranslation();

    const dispatch = useDispatch();

    const currentUser = useSelector(selectors.selectCurrentUser);

    // 보기(월간·주간)와 기준 날짜. 처음 보기는 사용자 설정을 한 번만 읽는다.
    const { view, year, month, weeks, onPrev, onNext, onToday, onViewChange } =
      useCalendarNavigation(currentUser && currentUser.defaultCalendarView);

    const isWeekView = view === CalendarViews.WEEK;

    useEffect(() => {
      if (onVisibleRangeChange) {
        onVisibleRangeChange(getCalendarFetchRange(weeks));
      }
    }, [weeks, onVisibleRangeChange]);

    // 공휴일은 보이는 달마다 받는다: 월간은 그 달, 주간은 그 주가 걸친 달들 (R10.1/R10.2).
    const visibleYearMonths = useMemo(() => {
      if (!isWeekView) {
        return [{ year, month: month + 1 }];
      }

      const keys = [...new Set(weeks[0].map(({ date }) => date.slice(0, 7)))];

      return keys.map((key) => {
        const [keyYear, keyMonth] = key.split('-').map(Number);

        return { year: keyYear, month: keyMonth };
      });
    }, [isWeekView, weeks, year, month]);

    const { holidays, holidayError } = useCalendarHolidays(visibleYearMonths);

    // 마감일 카드 클릭 → 해당 카드 모달을 연다(R8.3). 카드 라우트로 이동하는 기존 메커니즘
    // (dispatch(push(Paths.CARDS...)))을 그대로 재사용한다.
    const handleDueDateClick = useCallback(
      (cardId) => {
        dispatch(push(Paths.CARDS.replace(':id', cardId)));
      },
      [dispatch],
    );

    // ── 날짜키별 그룹핑 ──────────────────────────────────────────────────────
    // all-day 일정은 UTC date 경계로(다일은 범위 확장), time-based 일정은 로컬 date 로 셀 배치한다.
    const eventsByDateKey = useMemo(() => {
      if (!calendarEvents) {
        return {};
      }

      return groupByDateKey(calendarEvents, (event) => {
        if (event.eventKind === CalendarEventKinds.ALL_DAY) {
          return getAllDayDateKeys(event.startAt, event.endAt);
        }

        return getLocalDateKey(event.startAt);
      });
    }, [calendarEvents]);

    // 마감일 카드는 카드에 보이는 날짜와 같도록 dueDate 의 현지 날짜 칸에 놓는다 (R8.1).
    // 서버 기간 필터는 UTC 날짜지만 요청을 앞뒤 하루씩 넓혀 시간대 차이를 흡수한다.
    // 셀렉터가 매번 파생하므로 dueDate 추가/변경/제거가 즉시 반영된다 (R8.7 / Correctness Property 4).
    const dueDatesByDateKey = useMemo(() => {
      if (!dueDateCards) {
        return {};
      }

      return groupByDateKey(dueDateCards, (card) => getLocalDateKey(card.dueDate));
    }, [dueDateCards]);

    const holidaysByDateKey = useMemo(
      () => groupByDateKey(holidays, (holiday) => holiday.date),
      [holidays],
    );

    return (
      <div className={styles.wrapper}>
        {title && <CalendarScopeHeader title={title} summary={summary} closePath={closePath} />}

        <CalendarToolbar
          view={view}
          year={year}
          month={month}
          weekDays={isWeekView ? weeks[0] : undefined}
          onPrev={onPrev}
          onNext={onNext}
          onToday={onToday}
          onViewChange={onViewChange}
        />

        {children}

        {warning && <Message warning className={styles.holidayNotice} content={warning} />}

        {holidayError && (
          <Message
            warning
            className={styles.holidayNotice}
            content={t('common.holidayInformationUnavailable', {
              defaultValue: 'Holiday information is currently unavailable.',
            })}
          />
        )}

        {isWeekView ? (
          <CalendarWeekGrid
            days={weeks[0]}
            calendarEvents={calendarEvents}
            dueDatesByDateKey={dueDatesByDateKey}
            holidaysByDateKey={holidaysByDateKey}
            timeRange={timeRange}
            language={language}
            canCreateEvent={canCreateEvent}
            onDueDateClick={handleDueDateClick}
          />
        ) : (
          <CalendarGrid
            weeks={weeks}
            eventsByDateKey={eventsByDateKey}
            dueDatesByDateKey={dueDatesByDateKey}
            holidaysByDateKey={holidaysByDateKey}
            language={language}
            canCreateEvent={canCreateEvent}
            onDueDateClick={handleDueDateClick}
          />
        )}
      </div>
    );
  },
);

CalendarContent.propTypes = {
  /* eslint-disable react/forbid-prop-types */
  calendarEvents: PropTypes.array.isRequired,
  dueDateCards: PropTypes.array.isRequired,
  /* eslint-enable react/forbid-prop-types */
  canCreateEvent: PropTypes.bool,
  warning: PropTypes.string,
  title: PropTypes.string,
  summary: PropTypes.string,
  closePath: PropTypes.string,
  timeRange: PropTypes.shape({
    startHour: PropTypes.number.isRequired,
    endHour: PropTypes.number.isRequired,
  }),
  onVisibleRangeChange: PropTypes.func,
  children: PropTypes.node,
};

CalendarContent.defaultProps = {
  canCreateEvent: true,
  warning: undefined,
  title: undefined,
  summary: undefined,
  closePath: undefined,
  timeRange: DEFAULT_TIME_RANGE,
  onVisibleRangeChange: undefined,
  children: null,
};

export default CalendarContent;
