/*!
 * useWikiSidebar 단위 테스트: 트리 사이드바 너비·접힘을 기억하고, 깨진 값은 기본값으로 돌린다
 */

import { act, renderHook } from '@testing-library/react';

import useWikiSidebar, {
  DEFAULT_WIDTH,
  MAX_WIDTH,
  MIN_WIDTH,
  STORAGE_KEY,
} from '../../components/wiki/useWikiSidebar';

const saved = () => JSON.parse(window.localStorage.getItem(STORAGE_KEY));

describe('useWikiSidebar', () => {
  beforeEach(() => window.localStorage.clear());

  it('저장된 값이 없으면 기본 너비로 펼쳐 둔다', () => {
    const { result } = renderHook(() => useWikiSidebar());

    expect(result.current.width).toBe(DEFAULT_WIDTH);
    expect(result.current.isCollapsed).toBe(false);
  });

  it('저장된 값을 되살리되 범위 밖 너비는 끝값으로, 깨진 값은 기본값으로 돌린다', () => {
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify({ width: 9999, isCollapsed: true }));
    expect(renderHook(() => useWikiSidebar()).result.current).toMatchObject({
      width: MAX_WIDTH,
      isCollapsed: true,
    });

    window.localStorage.setItem(STORAGE_KEY, JSON.stringify({ width: 'abc', isCollapsed: 'y' }));
    expect(renderHook(() => useWikiSidebar()).result.current).toMatchObject({
      width: DEFAULT_WIDTH,
      isCollapsed: false,
    });

    window.localStorage.setItem(STORAGE_KEY, '{broken');
    expect(renderHook(() => useWikiSidebar()).result.current.width).toBe(DEFAULT_WIDTH);
  });

  it('너비를 범위 안으로 맞춰 바꾸고, 접힘과 함께 기억한다', () => {
    const { result } = renderHook(() => useWikiSidebar());

    act(() => result.current.setWidth(100));
    expect(result.current.width).toBe(MIN_WIDTH);

    act(() => result.current.setWidth(333.6));
    act(() => result.current.toggleCollapsed());

    expect(result.current).toMatchObject({ width: 334, isCollapsed: true });
    expect(saved()).toEqual({ width: 334, isCollapsed: true });
  });
});
