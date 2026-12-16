/*!
 * WikiSearchResults: 위키 트리 아래 "본문에서 찾은 문서" 묶음
 */

import React from 'react';
import { MemoryRouter } from 'react-router';
import { render, screen } from '@testing-library/react';
import '@testing-library/jest-dom';

import Paths from '../../constants/Paths';
import WikiSearchResults from '../../components/wiki/WikiSearchResults';

jest.mock('react-i18next', () => ({
  useTranslation: () => [(key, options) => (options ? `${key} ${JSON.stringify(options)}` : key)],
}));

const pagesById = new Map([
  ['w1', { id: 'w1', title: '배포 가이드' }],
  ['w2', { id: 'w2', title: '회의록' }],
]);

const renderResults = ({ status, items = [] }) =>
  render(
    <MemoryRouter>
      <WikiSearchResults projectId="p1" status={status} items={items} pagesById={pagesById} />
    </MemoryRouter>,
  );

describe('WikiSearchResults', () => {
  // 알림 영역이 글자를 든 채 새로 붙으면 낭독기가 읽지 않으므로, 쉬는 동안에도 빈 채로 둔다
  it('keeps only an empty live region while idle', () => {
    renderResults({ status: 'idle' });

    expect(screen.getByRole('status')).toBeEmptyDOMElement();
    expect(screen.queryByText('common.wikiContentSearchResults')).not.toBeInTheDocument();
  });

  it('announces how many pages were found', () => {
    renderResults({
      status: 'done',
      items: [
        { wikiPageId: 'w1', heading: null, snippet: '가' },
        { wikiPageId: 'gone', heading: null, snippet: '나' },
      ],
    });

    expect(screen.getByRole('status')).toHaveTextContent(
      'common.wikiContentSearchResultCount {"count":1}',
    );
  });

  it('links each result to its page with heading and snippet', () => {
    renderResults({
      status: 'done',
      items: [
        { wikiPageId: 'w1', heading: '롤백', snippet: '이전 태그로 되돌린다' },
        { wikiPageId: 'w2', heading: null, snippet: '안건 정리' },
      ],
    });

    const links = screen.getAllByRole('link');

    expect(screen.getByText('common.wikiContentSearchResults')).toBeInTheDocument();
    expect(links).toHaveLength(2);
    expect(links[0]).toHaveAttribute(
      'href',
      Paths.PROJECTS_WIKI_PAGE.replace(':id', 'p1').replace(':pageId', 'w1'),
    );
    expect(links[0]).toHaveTextContent('배포 가이드');
    expect(links[0]).toHaveTextContent('롤백');
    expect(links[0]).toHaveTextContent('이전 태그로 되돌린다');
    expect(links[1]).toHaveTextContent('회의록');
  });

  it('skips results whose page is not in the tree anymore', () => {
    renderResults({
      status: 'done',
      items: [{ wikiPageId: 'gone', heading: null, snippet: '지워진 문서' }],
    });

    expect(screen.queryAllByRole('link')).toHaveLength(0);
    expect(screen.getByText('common.wikiNoContentSearchResults')).toBeInTheDocument();
  });

  it.each([
    ['loading', 'common.wikiContentSearching'],
    ['done', 'common.wikiNoContentSearchResults'],
    ['unavailable', 'common.wikiContentSearchUnavailable'],
    ['error', 'common.wikiContentSearchFailed'],
  ])('announces the %s state', (status, message) => {
    renderResults({ status });

    expect(screen.getByRole('status')).toHaveTextContent(message);
  });

  it('keeps showing the previous results while loading', () => {
    renderResults({
      status: 'loading',
      items: [{ wikiPageId: 'w1', heading: null, snippet: '내용' }],
    });

    expect(screen.getAllByRole('link')).toHaveLength(1);
    expect(screen.getByRole('status')).toHaveTextContent('common.wikiContentSearching');
  });
});
