/*!
 * useWikiSearch: 위키 본문 의미 검색(디바운스·Enter 즉시·늦은 응답 버리기·오류 상태)
 */

import { act, renderHook } from '@testing-library/react';

import api from '../../api';
import useWikiSearch, { DEBOUNCE_MS, MAX_QUERY_LENGTH } from '../../components/wiki/useWikiSearch';

let mockState;

jest.mock('react-redux', () => ({
  useSelector: (selector) => selector(mockState),
}));

jest.mock('../../api', () => ({
  __esModule: true,
  default: { searchWikiPages: jest.fn() },
}));

const createState = (isWikiSearchEnabled) => ({
  common: { bootstrap: { isWikiSearchEnabled } },
  auth: { accessToken: 'token' },
});

// 응답을 테스트가 직접 풀어 줄 수 있는 약속
const deferred = () => {
  let resolve;
  let reject;
  const promise = new Promise((res, rej) => {
    resolve = res;
    reject = rej;
  });
  return { promise, resolve, reject };
};

const flush = () => act(async () => {});

describe('useWikiSearch', () => {
  beforeEach(() => {
    jest.useFakeTimers();
    api.searchWikiPages.mockReset();
    mockState = createState(true);
  });

  afterEach(() => {
    jest.useRealTimers();
  });

  const renderSearch = (query) =>
    renderHook(({ q }) => useWikiSearch('p1', q), { initialProps: { q: query } });

  it('does nothing when wiki search is not enabled', () => {
    mockState = createState(false);
    const { result } = renderSearch('배포 절차');

    act(() => {
      jest.advanceTimersByTime(DEBOUNCE_MS);
    });

    expect(result.current.isEnabled).toBe(false);
    expect(result.current.status).toBe('idle');
    expect(api.searchWikiPages).not.toHaveBeenCalled();
  });

  it('does not search for fewer than 2 characters', () => {
    const { result } = renderSearch(' 배 ');

    act(() => {
      jest.advanceTimersByTime(DEBOUNCE_MS);
    });

    expect(result.current.status).toBe('idle');
    expect(api.searchWikiPages).not.toHaveBeenCalled();
  });

  it(`waits ${DEBOUNCE_MS}ms after the last keystroke`, async () => {
    api.searchWikiPages.mockResolvedValue({ items: [{ wikiPageId: 'w1' }] });
    const { result, rerender } = renderSearch('배포');

    act(() => {
      jest.advanceTimersByTime(DEBOUNCE_MS - 1);
    });
    rerender({ q: '배포 절차' });
    act(() => {
      jest.advanceTimersByTime(DEBOUNCE_MS - 1);
    });

    expect(api.searchWikiPages).not.toHaveBeenCalled();

    act(() => {
      jest.advanceTimersByTime(1);
    });

    expect(result.current.status).toBe('loading');
    await flush();

    expect(api.searchWikiPages).toHaveBeenCalledTimes(1);
    expect(api.searchWikiPages).toHaveBeenCalledWith('p1', '배포 절차', {
      Authorization: 'Bearer token',
    });
    expect(result.current.status).toBe('done');
    expect(result.current.items).toEqual([{ wikiPageId: 'w1' }]);
  });

  it('searches at once on submit', async () => {
    api.searchWikiPages.mockResolvedValue({ items: [] });
    const { result } = renderSearch('  배포 절차  ');

    act(() => {
      result.current.submit();
    });
    await flush();

    expect(api.searchWikiPages).toHaveBeenCalledWith('p1', '배포 절차', expect.anything());
    expect(result.current.status).toBe('done');
  });

  it(`cuts the query to ${MAX_QUERY_LENGTH} characters`, async () => {
    api.searchWikiPages.mockResolvedValue({ items: [] });
    const { result } = renderSearch('가'.repeat(MAX_QUERY_LENGTH + 5));

    act(() => {
      result.current.submit();
    });
    await flush();

    expect(api.searchWikiPages.mock.calls[0][1]).toBe('가'.repeat(MAX_QUERY_LENGTH));
  });

  it('ignores a response to an older query', async () => {
    const first = deferred();
    const second = deferred();
    api.searchWikiPages.mockReturnValueOnce(first.promise).mockReturnValueOnce(second.promise);
    const { result, rerender } = renderSearch('첫 질의');

    act(() => {
      result.current.submit();
    });
    rerender({ q: '둘째 질의' });
    act(() => {
      result.current.submit();
    });

    await act(async () => {
      second.resolve({ items: [{ wikiPageId: 'new' }] });
    });
    await act(async () => {
      first.resolve({ items: [{ wikiPageId: 'old' }] });
    });

    expect(result.current.items).toEqual([{ wikiPageId: 'new' }]);
  });

  it('clears the results when the query is cleared', async () => {
    api.searchWikiPages.mockResolvedValue({ items: [{ wikiPageId: 'w1' }] });
    const { result, rerender } = renderSearch('배포');

    act(() => {
      result.current.submit();
    });
    await flush();
    rerender({ q: '' });

    expect(result.current.status).toBe('idle');
    expect(result.current.items).toEqual([]);
  });

  it('reports 503 as unavailable and other failures as error', async () => {
    api.searchWikiPages
      .mockRejectedValueOnce({ code: 'E_SERVICE_UNAVAILABLE' })
      .mockRejectedValueOnce(new Error('network'));
    const { result, rerender } = renderSearch('배포');

    act(() => {
      result.current.submit();
    });
    await flush();

    expect(result.current.status).toBe('unavailable');

    rerender({ q: '롤백' });
    act(() => {
      result.current.submit();
    });
    await flush();

    expect(result.current.status).toBe('error');
  });

  it('searches the same query again on submit after a failure', async () => {
    api.searchWikiPages
      .mockRejectedValueOnce({ code: 'E_SERVICE_UNAVAILABLE' })
      .mockResolvedValueOnce({ items: [{ wikiPageId: 'w1' }] });
    const { result } = renderSearch('배포');

    act(() => {
      result.current.submit();
    });
    await flush();

    expect(result.current.status).toBe('unavailable');

    act(() => {
      result.current.submit();
    });
    await flush();

    expect(api.searchWikiPages).toHaveBeenCalledTimes(2);
    expect(result.current.status).toBe('done');
    expect(result.current.items).toEqual([{ wikiPageId: 'w1' }]);
  });
});
