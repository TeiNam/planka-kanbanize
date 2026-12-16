/*!
 * Copyright (c) 2024 PLANKA Software GmbH
 * Licensed under the Fair Use License: https://github.com/plankanban/planka/blob/master/LICENSE.md
 */

import { useCallback, useEffect, useState } from 'react';
import { useSelector } from 'react-redux';

import api from '../../api';
import selectors from '../../selectors';

export const DEBOUNCE_MS = 400;
export const MIN_QUERY_LENGTH = 2;
// 서버가 받는 최대 길이(코드 포인트)
export const MAX_QUERY_LENGTH = 200;

const SERVICE_UNAVAILABLE_CODE = 'E_SERVICE_UNAVAILABLE';
const IDLE_RESULT = { status: 'idle', items: [] };

// 앞뒤 공백을 걷고 최대 길이로 자른다. 너무 짧으면 빈 문자열(검색하지 않음)
const normalizeQuery = (query) => {
  const chars = Array.from(query.trim());

  return chars.length < MIN_QUERY_LENGTH ? '' : chars.slice(0, MAX_QUERY_LENGTH).join('');
};

/**
 * 위키 본문 의미 검색. 입력이 멈추고 400ms 뒤, 또는 submit() 으로 바로 찾는다.
 * 검색 결과는 잠깐 보는 데이터라 ORM 에 넣지 않는다. 늦게 온 이전 질의의 응답은 버린다.
 * status: idle | loading | done | unavailable(임베더 장애) | error
 */
const useWikiSearch = (projectId, query) => {
  const isEnabled = useSelector(selectors.selectIsWikiSearchEnabled);
  const accessToken = useSelector(selectors.selectAccessToken);
  const normalizedQuery = isEnabled ? normalizeQuery(query) : '';
  const [searchedQuery, setSearchedQuery] = useState('');
  // Enter 마다 늘린다 — 같은 질의라도 다시 찾는다(임베더 장애 뒤 다시 해 보기)
  const [submitCount, setSubmitCount] = useState(0);
  const [result, setResult] = useState(IDLE_RESULT);

  useEffect(() => {
    if (!normalizedQuery) {
      setSearchedQuery('');
      return undefined;
    }

    const timeoutId = setTimeout(() => setSearchedQuery(normalizedQuery), DEBOUNCE_MS);

    return () => clearTimeout(timeoutId);
  }, [normalizedQuery]);

  useEffect(() => {
    if (!searchedQuery) {
      setResult(IDLE_RESULT);
      return undefined;
    }

    let isCancelled = false;
    const headers = accessToken ? { Authorization: `Bearer ${accessToken}` } : undefined;

    setResult((prevResult) => ({ ...prevResult, status: 'loading' }));

    api
      .searchWikiPages(projectId, searchedQuery, headers)
      .then(({ items }) => {
        if (!isCancelled) {
          setResult({ status: 'done', items });
        }
      })
      .catch((error) => {
        if (!isCancelled) {
          const status = error && error.code === SERVICE_UNAVAILABLE_CODE ? 'unavailable' : 'error';

          setResult({ status, items: [] });
        }
      });

    return () => {
      isCancelled = true;
    };
  }, [projectId, searchedQuery, submitCount, accessToken]);

  // Enter: 기다리지 않고 바로 찾는다
  const submit = useCallback(() => {
    if (normalizedQuery) {
      setSearchedQuery(normalizedQuery);
      setSubmitCount((prevCount) => prevCount + 1);
    }
  }, [normalizedQuery]);

  // 질의를 지우면 결과도 바로 비운다(디바운스를 기다리지 않음)
  const visibleResult = normalizedQuery ? result : IDLE_RESULT;

  return { isEnabled, ...visibleResult, submit };
};

export default useWikiSearch;
