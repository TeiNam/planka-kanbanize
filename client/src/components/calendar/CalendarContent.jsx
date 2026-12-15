/*!
 * Copyright (c) 2024 PLANKA Software GmbH
 * Licensed under the Fair Use License: https://github.com/plankanban/planka/blob/master/LICENSE.md
 */

import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import PropTypes from 'prop-types';
import { useDispatch, useSelector } from 'react-redux';
import { useTranslation } from 'react-i18next';
import { Message } from 'semantic-ui-react';

import api from '../../api';
import selectors from '../../selectors';
import Paths from '../../constants/Paths';
import { push } from '../../lib/redux-router';
import { CalendarEventKinds } from '../../constants/Enums';
import {
  generateMonthGrid,
  getAllDayDateKeys,
  getLocalDateKey,
  groupByDateKey,
  getCalendarFetchRange,
} from '../../utils/calendar';
import CalendarScopeHeader from './CalendarScopeHeader';
import CalendarToolbar from './CalendarToolbar';
import CalendarGrid from './CalendarGrid';

import styles from './CalendarContent.module.scss';

// 연/월(0-indexed)로 캐시 키 생성 (예: 2026-5 → "2026-6")
const getYearMonthKey = (year, month) => `${year}-${month + 1}`;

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
    onVisibleRangeChange,
    children,
  }) => {
    const [t, { language }] = useTranslation();

    const dispatch = useDispatch();

    // 선택된 월 상태. 최초 표시 시 현재 달로 초기화한다 (R2.5).
    const [selectedMonth, setSelectedMonth] = useState(() => {
      const now = new Date();
      return { year: now.getFullYear(), month: now.getMonth() };
    });

    const { year, month } = selectedMonth;

    // 공휴일은 redux-orm 등 영속 저장소에 두지 않고 컴포넌트 로컬 휘발성 상태로만 보관한다 (R10.4/R11.2).
    // ymKey(연-월) → holidays[] 형태이며, 실패 시 즉시 비운다.
    const [holidaysByYearMonth, setHolidaysByYearMonth] = useState({});
    const [holidayError, setHolidayError] = useState(false);

    const accessToken = useSelector(selectors.selectAccessToken);

    // 비동기 응답이 월 변경 이후 늦게 도착했을 때 stale 결과 반영을 막기 위한 요청 토큰.
    const requestTokenRef = useRef(0);

    // 월 그리드(일요일 시작, 월 경계 채움) — year/month 변경 시에만 재계산 (R2.1, R2.2)
    const weeks = useMemo(() => generateMonthGrid(year, month), [year, month]);

    useEffect(() => {
      if (onVisibleRangeChange) {
        onVisibleRangeChange(getCalendarFetchRange(weeks));
      }
    }, [weeks, onVisibleRangeChange]);

    // ── 공휴일 조회 (R10.1/R10.5) + 캐시 금지 정책 (R10.4/R11.2) ──────────────
    useEffect(() => {
      const yearMonthKey = getYearMonthKey(year, month);

      requestTokenRef.current += 1;
      const requestToken = requestTokenRef.current;
      let isCancelled = false;

      const headers = accessToken ? { Authorization: `Bearer ${accessToken}` } : undefined;

      // 서버 규약상 month 는 1~12 (컴포넌트 상태는 0-indexed 이므로 +1).
      api
        .fetchHolidays({ year, month: month + 1 }, headers)
        .then((response) => {
          // 늦게 도착한 stale 응답은 무시한다 (월이 이미 바뀐 경우).
          if (isCancelled || requestToken !== requestTokenRef.current) {
            return;
          }

          const items = (response && response.items) || [];
          setHolidayError(false);
          setHolidaysByYearMonth((prev) => ({
            ...prev,
            [yearMonthKey]: items,
          }));
        })
        .catch(() => {
          if (isCancelled || requestToken !== requestTokenRef.current) {
            return;
          }

          // 조회 실패: 해당 월 공휴일 표시 비움 + 이전 캐시 제거 (R11.2) 후 비차단 알림 (R11.3).
          setHolidaysByYearMonth((prev) => ({ ...prev, [yearMonthKey]: [] }));
          setHolidayError(true);
        });

      return () => {
        isCancelled = true;
      };
    }, [year, month, accessToken]);

    // 네비게이션 핸들러 (R2.4): 이전/다음/오늘
    const handlePrevMonth = useCallback(() => {
      setSelectedMonth((prev) => {
        const date = new Date(prev.year, prev.month - 1, 1);
        return { year: date.getFullYear(), month: date.getMonth() };
      });
    }, []);

    const handleNextMonth = useCallback(() => {
      setSelectedMonth((prev) => {
        const date = new Date(prev.year, prev.month + 1, 1);
        return { year: date.getFullYear(), month: date.getMonth() };
      });
    }, []);

    const handleToday = useCallback(() => {
      const now = new Date();
      setSelectedMonth({ year: now.getFullYear(), month: now.getMonth() });
    }, []);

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

    // 현재 월의 공휴일만 날짜키별로 그룹핑한다 (R10.2). 휘발성 상태 + 실패 시 빈 집합 (R11.2).
    const holidaysByDateKey = useMemo(() => {
      const currentHolidays = holidaysByYearMonth[getYearMonthKey(year, month)] || [];
      return groupByDateKey(currentHolidays, (holiday) => holiday.date);
    }, [holidaysByYearMonth, year, month]);

    return (
      <div className={styles.wrapper}>
        {title && <CalendarScopeHeader title={title} summary={summary} closePath={closePath} />}

        <CalendarToolbar
          year={year}
          month={month}
          onPrevMonth={handlePrevMonth}
          onNextMonth={handleNextMonth}
          onToday={handleToday}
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

        <CalendarGrid
          weeks={weeks}
          eventsByDateKey={eventsByDateKey}
          dueDatesByDateKey={dueDatesByDateKey}
          holidaysByDateKey={holidaysByDateKey}
          language={language}
          canCreateEvent={canCreateEvent}
          onDueDateClick={handleDueDateClick}
        />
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
  onVisibleRangeChange: PropTypes.func,
  children: PropTypes.node,
};

CalendarContent.defaultProps = {
  canCreateEvent: true,
  warning: undefined,
  title: undefined,
  summary: undefined,
  closePath: undefined,
  onVisibleRangeChange: undefined,
  children: null,
};

export default CalendarContent;
