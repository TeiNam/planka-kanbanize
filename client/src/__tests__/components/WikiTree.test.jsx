/*!
 * WikiTree 단위 테스트: 노드 접기, 제목 검색, 사이드바 접기, 너비 조절
 */

/* eslint-disable react/prop-types */

import React from 'react';
import { fireEvent, render, screen } from '@testing-library/react';

import WikiTree from '../../components/wiki/WikiTree';
import { DEFAULT_WIDTH, STORAGE_KEY, WIDTH_STEP } from '../../components/wiki/useWikiSidebar';

jest.mock('react-i18next', () => ({
  useTranslation: () => [(key, options = {}) => [key, ...Object.values(options)].join(':')],
}));

jest.mock('react-router', () => ({
  Link: ({ to, children, className }) => (
    <a href={to} className={className}>
      {children}
    </a>
  ),
}));

// 본문 의미 검색은 훅을 바꿔 끼워 상태만 정한다(훅 자체는 useWikiSearch.test.js)
let mockContentSearch;

jest.mock('../../components/wiki/useWikiSearch', () => ({
  __esModule: true,
  default: (...args) => mockContentSearch(...args),
}));

jest.mock('../../lib/popup', () => ({
  usePopup:
    () =>
    ({ children }) =>
      children,
}));

const node = (id, title, children = []) => ({
  page: { id, title, type: 'markdown', projectId: 'p1' },
  children,
});

const tree = {
  active: [
    node('a', '온보딩 가이드', [node('a1', '개발 환경', [node('a1x', 'Docker 설치')])]),
    node('b', '회의록'),
  ],
  archived: [],
};

const renderTree = (treeProp = tree) =>
  render(<WikiTree tree={treeProp} projectId="p1" selectedId="a1" />);
const linkTitles = () => screen.queryAllByRole('link').map((link) => link.textContent);

describe('WikiTree', () => {
  beforeEach(() => {
    window.localStorage.clear();
    mockContentSearch = jest.fn(() => ({
      isEnabled: false,
      status: 'idle',
      items: [],
      submit: jest.fn(),
    }));
  });

  it('하위가 있는 문서는 접고 펼 수 있다', () => {
    renderTree();

    const toggle = screen.getByRole('button', { name: 'common.wikiToggleChildren:온보딩 가이드' });
    expect(toggle.getAttribute('aria-expanded')).toBe('true');

    fireEvent.click(toggle);

    expect(toggle.getAttribute('aria-expanded')).toBe('false');
    expect(linkTitles()).toEqual(['온보딩 가이드', '회의록']);
  });

  it('제목 검색은 맞는 문서와 상위만 펼쳐 보이고, 없으면 안내한다', () => {
    renderTree();
    fireEvent.click(
      screen.getByRole('button', { name: 'common.wikiToggleChildren:온보딩 가이드' }),
    );

    const search = screen.getByRole('searchbox', { name: 'common.wikiSearchPages' });
    fireEvent.change(search, { target: { value: 'docker' } });

    expect(linkTitles()).toEqual(['온보딩 가이드', '개발 환경', 'Docker 설치']);

    fireEvent.change(search, { target: { value: '없는 말' } });
    expect(screen.getByText('common.wikiNoSearchResults')).toBeTruthy();

    fireEvent.keyDown(search, { key: 'Escape' });
    expect(search.value).toBe('');
  });

  it('사이드바를 접으면 트리를 숨기고 펼치기 버튼만 남기며, 그 상태를 기억한다', () => {
    renderTree();

    fireEvent.click(screen.getByRole('button', { name: 'common.wikiCollapseSidebar' }));

    expect(linkTitles()).toEqual([]);
    expect(JSON.parse(window.localStorage.getItem(STORAGE_KEY)).isCollapsed).toBe(true);

    fireEvent.click(screen.getByRole('button', { name: 'common.wikiExpandSidebar' }));
    expect(linkTitles()).toContain('회의록');
  });

  it('사이드바를 접고 펼 때 포커스가 반대쪽 버튼으로 옮겨 간다', () => {
    renderTree();

    fireEvent.click(screen.getByRole('button', { name: 'common.wikiCollapseSidebar' }));
    expect(document.activeElement).toBe(
      screen.getByRole('button', { name: 'common.wikiExpandSidebar' }),
    );

    fireEvent.click(screen.getByRole('button', { name: 'common.wikiExpandSidebar' }));
    expect(document.activeElement).toBe(
      screen.getByRole('button', { name: 'common.wikiCollapseSidebar' }),
    );
  });

  it('검색 중에는 눌러도 소용없는 접기 버튼을 감추고, 결과 없음은 읽어 준다', () => {
    renderTree({ ...tree, archived: [node('z', '옛 온보딩')] });
    const search = screen.getByRole('searchbox', { name: 'common.wikiSearchPages' });

    fireEvent.change(search, { target: { value: '온보딩' } });

    expect(screen.queryAllByRole('button', { name: /common.wikiToggleChildren/ })).toEqual([]);
    expect(screen.getByRole('button', { name: 'common.wikiArchivedGroup:1' }).disabled).toBe(true);

    fireEvent.change(search, { target: { value: '없는 말' } });
    // 본문 검색 알림 영역과 따로, 제목 거르기 결과를 읽어 주는 알림 영역
    expect(screen.getAllByRole('status')[0].textContent).toBe('common.wikiNoSearchResults');
  });

  it('너비 핸들은 키보드로 조절되고, 두 번 누르면 기본 너비로 돌아간다', () => {
    const { container } = renderTree();
    const handle = screen.getByRole('separator', { name: 'common.wikiResizeSidebar' });

    fireEvent.keyDown(handle, { key: 'ArrowRight' });

    expect(handle.getAttribute('aria-valuenow')).toBe(String(DEFAULT_WIDTH + WIDTH_STEP));
    expect(container.querySelector('nav').style.width).toBe(`${DEFAULT_WIDTH + WIDTH_STEP}px`);

    fireEvent.doubleClick(handle);
    expect(handle.getAttribute('aria-valuenow')).toBe(String(DEFAULT_WIDTH));
  });

  it('본문 검색을 쓸 수 있으면 질의를 넘기고, Enter 로 바로 찾고, 결과를 트리 아래 묶어 보인다', () => {
    const submit = jest.fn();
    mockContentSearch = jest.fn(() => ({
      isEnabled: true,
      status: 'done',
      items: [
        { wikiPageId: 'a1x', heading: '설치', snippet: '도커를 깐다' },
        { wikiPageId: 'archived-or-gone', heading: null, snippet: '보이면 안 됨' },
      ],
      submit,
    }));
    renderTree();

    const search = screen.getByRole('searchbox', { name: 'common.wikiSearchPagesAndContent' });
    fireEvent.change(search, { target: { value: '컨테이너 준비' } });
    fireEvent.keyDown(search, { key: 'Enter' });

    expect(mockContentSearch).toHaveBeenLastCalledWith('p1', '컨테이너 준비');
    expect(submit).toHaveBeenCalledTimes(1);
    expect(screen.getByText('common.wikiNoTitleResults')).toBeTruthy();

    const section = screen.getByRole('region', { name: 'common.wikiContentSearchResults' });
    const resultLinks = Array.from(section.querySelectorAll('a'));

    expect(resultLinks).toHaveLength(1);
    expect(resultLinks[0].textContent).toContain('Docker 설치');
    expect(resultLinks[0].textContent).toContain('도커를 깐다');
  });
});
