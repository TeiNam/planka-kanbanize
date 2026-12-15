/*!
 * Copyright (c) 2024 PLANKA Software GmbH
 * Licensed under the Fair Use License: https://github.com/plankanban/planka/blob/master/LICENSE.md
 */

import { useEffect, useMemo, useRef, useState } from 'react';
import { useSelector } from 'react-redux';

import api from '../../api';
import selectors from '../../selectors';

// 연/월(1~12)로 캐시 키 생성 (예: 2026, 6 → "2026-6")
const getYearMonthKey = (year, month) => `${year}-${month}`;

// 보이는 달들({ year, month: 1~12 } — 월간 1개, 해·달을 넘는 주간 2개)의 공휴일을 받는다. redux 등 영속 저장소에 두지 않는
// 휘발성 상태이고(R10.4/R11.2), 하나라도 실패하면 그 달들을 비우고 holidayError 를 켠다(R11.3).
// 달이 바뀐 뒤 늦게 온 응답은 요청 토큰으로 버린다.
const useCalendarHolidays = (yearMonths) => {
  const accessToken = useSelector(selectors.selectAccessToken);

  const [holidaysByYearMonth, setHolidaysByYearMonth] = useState({});
  const [holidayError, setHolidayError] = useState(false);

  const requestTokenRef = useRef(0);

  // 같은 달 목록이면 배열이 새로 만들어져도 다시 받지 않는다
  const yearMonthsKey = yearMonths.map(({ year, month }) => getYearMonthKey(year, month)).join(',');

  useEffect(() => {
    const requested = yearMonthsKey.split(',').map((key) => {
      const [year, month] = key.split('-').map(Number);

      return { key, year, month };
    });

    requestTokenRef.current += 1;
    const requestToken = requestTokenRef.current;
    let isCancelled = false;

    const headers = accessToken ? { Authorization: `Bearer ${accessToken}` } : undefined;
    const isStale = () => isCancelled || requestToken !== requestTokenRef.current;

    // 서버 규약상 month 는 1~12 다.
    Promise.all(requested.map(({ year, month }) => api.fetchHolidays({ year, month }, headers)))
      .then((responses) => {
        if (isStale()) {
          return;
        }

        setHolidayError(false);
        setHolidaysByYearMonth((prev) => ({
          ...prev,
          ...Object.fromEntries(
            requested.map(({ key }, index) => [
              key,
              (responses[index] && responses[index].items) || [],
            ]),
          ),
        }));
      })
      .catch(() => {
        if (isStale()) {
          return;
        }

        setHolidaysByYearMonth((prev) => ({
          ...prev,
          ...Object.fromEntries(requested.map(({ key }) => [key, []])),
        }));
        setHolidayError(true);
      });

    return () => {
      isCancelled = true;
    };
  }, [yearMonthsKey, accessToken]);

  const holidays = useMemo(
    () => yearMonthsKey.split(',').flatMap((key) => holidaysByYearMonth[key] || []),
    [yearMonthsKey, holidaysByYearMonth],
  );

  return { holidays, holidayError };
};

export default useCalendarHolidays;
