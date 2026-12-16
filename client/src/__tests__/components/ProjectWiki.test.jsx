/*!
 * ProjectWiki 단위 테스트
 * 빈 위키의 "첫 문서 만들기", 트리의 아카이브 묶음, 문서를 고르면 본문 받기,
 * 편집 저장이 baseVersion 을 싣는지, 충돌 안내가 편집 내용을 지키는지 본다.
 */

/* eslint-disable react/prop-types */

import React from 'react';
import { act, fireEvent, render, screen } from '@testing-library/react';

import EntryActionTypes from '../../constants/EntryActionTypes';
import ProjectWiki from '../../components/wiki/ProjectWiki';

let mockState;
const mockListeners = new Set();
const mockDispatch = jest.fn();

// 상태를 바꾸면 구독한 컴포넌트가 다시 그려지는 아주 작은 가짜 스토어
jest.mock('react-redux', () => {
  // eslint-disable-next-line global-require
  const ReactModule = require('react');

  return {
    useSelector: (selector) => {
      const [, forceUpdate] = ReactModule.useReducer((count) => count + 1, 0);

      ReactModule.useEffect(() => {
        mockListeners.add(forceUpdate);

        return () => mockListeners.delete(forceUpdate);
      }, []);

      return selector(mockState);
    },
    useDispatch: () => mockDispatch,
  };
});

jest.mock('react-i18next', () => ({
  useTranslation: () => [
    (key, options = {}) => [key, ...Object.values(options)].join(':'),
    { language: 'en' },
  ],
}));

jest.mock('react-router', () => ({
  Link: ({ to, children, className }) => (
    <a href={to} className={className}>
      {children}
    </a>
  ),
}));

jest.mock('../../selectors', () => ({
  __esModule: true,
  default: {
    selectPath: (state) => state.path,
    selectCurrentProject: () => ({ id: 'p1', name: 'Project' }),
    selectCurrentUserId: () => 'u1',
    selectAccessToken: () => 'token',
    selectIsWikiSearchEnabled: () => false,
    selectIsProjectWithIdExternalAccessibleForCurrentUser: () => false,
    makeSelectWikiTreeByProjectId: () => (state) => state.tree,
    selectWikiPageById: (state, id) => state.pages[id] || null,
    makeSelectAttachmentsByWikiPageId: () => (state) => state.attachments || [],
  },
}));

jest.mock('../../api', () => ({
  __esModule: true,
  default: {
    // 끝나지 않는 요청: 수정 기록이 테스트 밖에서 상태를 바꾸지 않게 한다
    getWikiPageRevisions: jest.fn(() => new Promise(() => {})),
    getWikiPageRevision: jest.fn(() => new Promise(() => {})),
  },
}));

jest.mock('../../lib/popup', () => {
  // eslint-disable-next-line global-require
  const ReactModule = require('react');

  return {
    usePopup: () => ReactModule.forwardRef(({ children }) => children),
  };
});

jest.mock(
  '../../components/common/Markdown',
  () =>
    function MockMarkdown({ children }) {
      return <div data-testid="markdown">{children}</div>;
    },
);

jest.mock(
  '../../components/common/MarkdownEditor',
  () =>
    function MockMarkdownEditor({ defaultValue, onChange }) {
      return (
        <textarea
          data-testid="markdown-editor"
          defaultValue={defaultValue}
          onChange={(event) => onChange(event.target.value)}
        />
      );
    },
);

jest.mock(
  '../../components/common/TimeAgo',
  () =>
    function MockTimeAgo() {
      return <span>time</span>;
    },
);

const makePage = (overrides) => ({
  projectId: 'p1',
  parentId: null,
  type: 'markdown',
  othersPermission: 'edit',
  creatorUserId: 'u1',
  isArchived: false,
  version: 1,
  position: 65536,
  isBodyLoaded: false,
  updatedAt: '2026-12-15T00:00:00.000Z',
  createdAt: '2026-12-15T00:00:00.000Z',
  ...overrides,
});

const setState = (nextState) => {
  mockState = { ...mockState, ...nextState };

  act(() => {
    mockListeners.forEach((listener) => listener());
  });
};

const renderWiki = (state) => {
  mockState = state;

  return render(<ProjectWiki />);
};

describe('ProjectWiki', () => {
  beforeEach(() => {
    mockDispatch.mockClear();
    mockListeners.clear();
  });

  it('빈 위키는 목록을 받고 "첫 문서 만들기"를 보인다', () => {
    renderWiki({
      path: { projectId: 'p1', isWikiView: true, wikiPageId: null },
      tree: { active: [], archived: [] },
      pages: {},
    });

    expect(screen.getByText('common.wikiCreateFirstPage')).toBeTruthy();
    expect(mockDispatch).toHaveBeenCalledWith(
      expect.objectContaining({
        type: EntryActionTypes.WIKI_PAGES_FETCH,
        payload: { projectId: 'p1' },
      }),
    );
  });

  it('아카이브된 문서는 접힌 "아카이브 (n)" 묶음에만 있다', () => {
    const a = makePage({ id: 'a', title: 'Overview' });
    const b = makePage({ id: 'b', parentId: 'a', title: 'API rules' });
    const c = makePage({ id: 'c', title: 'Old notes', isArchived: true });
    const d = makePage({ id: 'd', parentId: 'c', title: 'Old child' });

    renderWiki({
      path: { projectId: 'p1', isWikiView: true, wikiPageId: 'a' },
      tree: {
        active: [{ page: a, children: [{ page: b, children: [] }] }],
        archived: [{ page: c, children: [{ page: d, children: [] }] }],
      },
      pages: { a, b, c, d },
    });

    expect(screen.getAllByText('Overview').length).toBeGreaterThan(0);
    // 트리와 본문 아래 하위 문서 목록 두 곳에 보인다
    expect(screen.getAllByText('API rules').length).toBeGreaterThan(0);
    expect(screen.queryByText('Old notes')).toBeNull();

    // 하위까지 센다
    fireEvent.click(screen.getByText('common.wikiArchivedGroup:2'));

    expect(screen.getByText('Old notes')).toBeTruthy();
    expect(screen.getByText('Old child')).toBeTruthy();
  });

  it('탭을 열면 최상위 첫 문서로 간다', () => {
    const a = makePage({ id: 'a', title: 'Overview' });

    renderWiki({
      path: { projectId: 'p1', isWikiView: true, wikiPageId: null },
      tree: { active: [{ page: a, children: [] }], archived: [] },
      pages: { a },
    });

    expect(mockDispatch).toHaveBeenCalledWith(
      expect.objectContaining({
        payload: expect.objectContaining({ args: ['/projects/p1/wiki/a'], method: 'replace' }),
      }),
    );
  });

  it('문서를 열 때마다 본문이 캐시돼 있어도 fetchWikiPage 를 디스패치한다', () => {
    const a = makePage({ id: 'a', title: 'Overview', body: 'hello', isBodyLoaded: true });
    const b = makePage({ id: 'b', title: 'Second' });

    renderWiki({
      path: { projectId: 'p1', isWikiView: true, wikiPageId: 'a' },
      tree: {
        active: [
          { page: a, children: [] },
          { page: b, children: [] },
        ],
        archived: [],
      },
      pages: { a, b },
    });

    // 캐시된 본문을 먼저 보여 주고, 연결된 카드 등은 응답으로 갱신한다
    expect(screen.getByTestId('markdown').textContent).toBe('hello');
    expect(mockDispatch).toHaveBeenCalledWith({
      type: EntryActionTypes.WIKI_PAGE_FETCH,
      payload: { id: 'a' },
    });
    expect(screen.getByText('Second').closest('a').getAttribute('href')).toBe(
      '/projects/p1/wiki/b',
    );

    setState({ path: { projectId: 'p1', isWikiView: true, wikiPageId: 'b' } });

    expect(mockDispatch).toHaveBeenCalledWith({
      type: EntryActionTypes.WIKI_PAGE_FETCH,
      payload: { id: 'b' },
    });

    // 다시 a 로 돌아오면(본문은 캐시) 또 받는다
    mockDispatch.mockClear();
    setState({ path: { projectId: 'p1', isWikiView: true, wikiPageId: 'a' } });

    expect(mockDispatch).toHaveBeenCalledWith({
      type: EntryActionTypes.WIKI_PAGE_FETCH,
      payload: { id: 'a' },
    });
    expect(
      mockDispatch.mock.calls.filter(
        ([action]) => action.type === EntryActionTypes.WIKI_PAGE_FETCH,
      ),
    ).toHaveLength(1);
  });

  it('편집 저장은 updateWikiPage(id, { title, body, baseVersion }) 이고 충돌하면 내용을 지키고 안내한다', () => {
    const a = makePage({
      id: 'a',
      title: 'Overview',
      body: 'hello',
      isBodyLoaded: true,
      version: 3,
    });

    renderWiki({
      path: { projectId: 'p1', isWikiView: true, wikiPageId: 'a' },
      tree: { active: [{ page: a, children: [] }], archived: [] },
      pages: { a },
    });

    fireEvent.click(screen.getByText('action.edit'));
    fireEvent.change(screen.getByDisplayValue('Overview'), { target: { value: '  New title ' } });
    fireEvent.change(screen.getByTestId('markdown-editor'), { target: { value: 'world' } });
    fireEvent.click(screen.getByText('action.save'));

    expect(mockDispatch).toHaveBeenCalledWith({
      type: EntryActionTypes.WIKI_PAGE_UPDATE,
      payload: { id: 'a', data: { title: 'New title', body: 'world', baseVersion: 3 } },
    });

    // 409 뒤 사가가 다시 받은 남의 판(또는 소켓으로 올라간 판)
    setState({
      pages: { a: { ...a, version: 4, title: 'Overview', body: 'their text' } },
    });

    expect(screen.getByText('common.wikiEditConflict')).toBeTruthy();
    expect(screen.getByTestId('markdown-editor').value).toBe('world');
    expect(screen.getByLabelText('common.title').value).toBe('  New title ');
  });

  it('저장이 성공해 내 내용이 새 판이 되면 읽기 화면으로 돌아간다', () => {
    const a = makePage({
      id: 'a',
      title: 'Overview',
      body: 'hello',
      isBodyLoaded: true,
      version: 3,
    });

    renderWiki({
      path: { projectId: 'p1', isWikiView: true, wikiPageId: 'a' },
      tree: { active: [{ page: a, children: [] }], archived: [] },
      pages: { a },
    });

    fireEvent.click(screen.getByText('action.edit'));
    fireEvent.change(screen.getByTestId('markdown-editor'), { target: { value: 'world' } });
    fireEvent.click(screen.getByText('action.save'));

    setState({ pages: { a: { ...a, version: 4, body: 'world' } } });

    expect(screen.queryByTestId('markdown-editor')).toBeNull();
    expect(screen.getByTestId('markdown').textContent).toBe('world');
  });

  it('저장 응답 전에 더 입력해도 내 저장은 충돌이 아니고 다음 저장은 새 판을 기준으로 한다', () => {
    const a = makePage({
      id: 'a',
      title: 'Overview',
      body: 'hello',
      isBodyLoaded: true,
      version: 3,
    });

    renderWiki({
      path: { projectId: 'p1', isWikiView: true, wikiPageId: 'a' },
      tree: { active: [{ page: a, children: [] }], archived: [] },
      pages: { a },
    });

    fireEvent.click(screen.getByText('action.edit'));
    fireEvent.change(screen.getByTestId('markdown-editor'), { target: { value: 'world' } });
    fireEvent.click(screen.getByText('action.save'));
    // 응답이 오기 전에 더 쓴다
    fireEvent.change(screen.getByTestId('markdown-editor'), { target: { value: 'world!' } });

    setState({ pages: { a: { ...a, version: 4, body: 'world' } } });

    expect(screen.queryByText('common.wikiEditConflict')).toBeNull();
    expect(screen.getByTestId('markdown-editor').value).toBe('world!');
    expect(screen.getByText('action.save').closest('button').disabled).toBe(false);

    fireEvent.click(screen.getByText('action.save'));

    expect(mockDispatch).toHaveBeenLastCalledWith({
      type: EntryActionTypes.WIKI_PAGE_UPDATE,
      payload: { id: 'a', data: { title: 'Overview', body: 'world!', baseVersion: 4 } },
    });
  });

  it('첨부 편집 버튼의 aria-label 은 있는 문구 키를 쓴다', () => {
    const a = makePage({ id: 'a', title: 'Overview', body: '', isBodyLoaded: true });

    renderWiki({
      path: { projectId: 'p1', isWikiView: true, wikiPageId: 'a' },
      tree: { active: [{ page: a, children: [] }], archived: [] },
      pages: { a },
      attachments: [{ id: 'x1', wikiPageId: 'a', name: 'spec.pdf', data: { url: '/x' } }],
    });

    expect(screen.getByLabelText('common.editAttachment:title')).toBeTruthy();
  });

  it('너무 긴 본문은 저장 버튼을 막는다', () => {
    const a = makePage({ id: 'a', title: 'Overview', body: '', isBodyLoaded: true });

    renderWiki({
      path: { projectId: 'p1', isWikiView: true, wikiPageId: 'a' },
      tree: { active: [{ page: a, children: [] }], archived: [] },
      pages: { a },
    });

    fireEvent.click(screen.getByText('action.edit'));
    // 한글 300,001 자 = 900,003 바이트
    fireEvent.change(screen.getByTestId('markdown-editor'), {
      target: { value: '가'.repeat(300001) },
    });

    expect(screen.getByText('common.wikiBodyTooLarge')).toBeTruthy();
    expect(screen.getByText('action.save').closest('button').disabled).toBe(true);
  });
});
