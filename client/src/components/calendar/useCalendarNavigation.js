/*!
 * Copyright (c) 2024 PLANKA Software GmbH
 * Licensed under the Fair Use License: https://github.com/plankanban/planka/blob/master/LICENSE.md
 */

import { useCallback, useMemo, useState } from 'react';

import { CalendarViews } from '../../constants/Enums';
import { generateMonthGrid, getLocalDateKey } from '../../utils/calendar';
import { getWeekDays, shiftDateKeyByDays } from '../../utils/calendar-week';

const DAYS_PER_WEEK = 7;

const parseDateKey = (dateKey) => {
  const [year, month, day] = dateKey.split('-').map(Number);

  return { year, month: month - 1, day };
};

const toFirstOfMonthKey = (year, month) =>
  new Date(Date.UTC(year, month, 1)).toISOString().slice(0, 10);

// 캘린더 보기(월간·주간)와 기준 날짜. 월간은 기준 날짜가 든 달, 주간은 그 날이 든 주를 보인다.
// 월 이동은 기준 날짜를 그 달 1일로, 주 이동은 7일씩 옮긴다. 보기를 바꿔도 기준 날짜는 그대로다.
const useCalendarNavigation = (initialView) => {
  const [state, setState] = useState(() => ({
    view: initialView === CalendarViews.WEEK ? CalendarViews.WEEK : CalendarViews.MONTH,
    anchorDateKey: getLocalDateKey(new Date()),
  }));

  const { view, anchorDateKey } = state;
  const { year, month } = parseDateKey(anchorDateKey);

  // 월간: 6주 안팎의 그리드, 주간: 한 주짜리 그리드(같은 칸 모양이라 기간 계산을 함께 쓴다)
  const weeks = useMemo(
    () =>
      view === CalendarViews.WEEK ? [getWeekDays(anchorDateKey)] : generateMonthGrid(year, month),
    [view, anchorDateKey, year, month],
  );

  const shiftBy = useCallback((direction) => {
    setState((prev) => {
      if (prev.view === CalendarViews.WEEK) {
        return {
          ...prev,
          anchorDateKey: shiftDateKeyByDays(prev.anchorDateKey, direction * DAYS_PER_WEEK),
        };
      }

      const current = parseDateKey(prev.anchorDateKey);

      return { ...prev, anchorDateKey: toFirstOfMonthKey(current.year, current.month + direction) };
    });
  }, []);

  const handlePrev = useCallback(() => shiftBy(-1), [shiftBy]);
  const handleNext = useCallback(() => shiftBy(1), [shiftBy]);

  const handleToday = useCallback(() => {
    setState((prev) => ({ ...prev, anchorDateKey: getLocalDateKey(new Date()) }));
  }, []);

  const handleViewChange = useCallback((nextView) => {
    setState((prev) => ({ ...prev, view: nextView }));
  }, []);

  return {
    view,
    year,
    month,
    weeks,
    onPrev: handlePrev,
    onNext: handleNext,
    onToday: handleToday,
    onViewChange: handleViewChange,
  };
};

export default useCalendarNavigation;
