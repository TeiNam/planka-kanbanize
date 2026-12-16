/*!
 * Copyright (c) 2024 PLANKA Software GmbH
 * Licensed under the Fair Use License: https://github.com/plankanban/planka/blob/master/LICENSE.md
 */

import { useCallback, useEffect, useState } from 'react';

export const STORAGE_KEY = 'planka.wikiSidebar';
export const MIN_WIDTH = 200;
export const MAX_WIDTH = 480;
export const DEFAULT_WIDTH = 260;
export const WIDTH_STEP = 16;

const clampWidth = (width) => Math.round(Math.min(MAX_WIDTH, Math.max(MIN_WIDTH, width)));

// 저장값은 사용자가 손댈 수 있는 외부 입력이라 형식·범위를 다시 확인한다
const readState = () => {
  let saved;
  try {
    saved = JSON.parse(window.localStorage.getItem(STORAGE_KEY));
  } catch {
    saved = null;
  }

  return {
    width: Number.isFinite(saved && saved.width) ? clampWidth(saved.width) : DEFAULT_WIDTH,
    isCollapsed: !!saved && saved.isCollapsed === true,
  };
};

// 위키 트리 사이드바의 너비와 접힘 상태. 새로 고쳐도 남도록 localStorage 에 기억한다
const useWikiSidebar = () => {
  const [state, setState] = useState(readState);

  useEffect(() => {
    try {
      window.localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
    } catch {
      // 저장하지 못해도 다음 방문에 기본값으로 돌아갈 뿐이다
    }
  }, [state]);

  const setWidth = useCallback((width) => {
    setState((prevState) => ({ ...prevState, width: clampWidth(width) }));
  }, []);

  const toggleCollapsed = useCallback(() => {
    setState((prevState) => ({ ...prevState, isCollapsed: !prevState.isCollapsed }));
  }, []);

  return { ...state, setWidth, toggleCollapsed };
};

export default useWikiSidebar;
