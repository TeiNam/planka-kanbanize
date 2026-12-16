/*!
 * WikiBreadcrumb 단위 테스트: 제목 위에 상위 문서 경로를 링크로 보여 준다
 */

/* eslint-disable react/prop-types */

import React from 'react';
import { render, screen } from '@testing-library/react';

import WikiBreadcrumb from '../../components/wiki/WikiBreadcrumb';
import Paths from '../../constants/Paths';

let mockTree;

jest.mock('react-redux', () => ({
  useSelector: (selector) => selector({}),
}));

jest.mock('react-i18next', () => ({
  useTranslation: () => [(key) => key],
}));

jest.mock('react-router', () => ({
  Link: ({ to, children }) => <a href={to}>{children}</a>,
}));

jest.mock('../../selectors', () => ({
  __esModule: true,
  default: { makeSelectWikiTreeByProjectId: () => () => mockTree },
}));

const mk = (id, title) => ({ id, title, projectId: 'p1' });
const node = (page, children = []) => ({ page, children });

describe('WikiBreadcrumb', () => {
  beforeEach(() => {
    mockTree = {
      active: [node(mk('a', '온보딩'), [node(mk('a1', '개발 환경'), [node(mk('a1x', 'Docker'))])])],
      archived: [node(mk('z', '옛 문서'), [node(mk('z1', '옛 하위'))])],
    };
  });

  it('상위 문서를 루트부터 링크로 잇는다', () => {
    render(<WikiBreadcrumb page={mk('a1x', 'Docker')} />);

    expect(screen.getByRole('navigation', { name: 'common.wikiBreadcrumb' })).toBeTruthy();
    const links = screen.getAllByRole('link');
    expect(links.map((link) => link.textContent)).toEqual(['온보딩', '개발 환경']);
    expect(links[1].getAttribute('href')).toBe(
      Paths.PROJECTS_WIKI_PAGE.replace(':id', 'p1').replace(':pageId', 'a1'),
    );
  });

  it('아카이브된 문서의 경로도 보여 주고, 최상위 문서에는 그리지 않는다', () => {
    const { container, rerender } = render(<WikiBreadcrumb page={mk('z1', '옛 하위')} />);
    expect(screen.getAllByRole('link').map((link) => link.textContent)).toEqual(['옛 문서']);

    rerender(<WikiBreadcrumb page={mk('a', '온보딩')} />);
    expect(container.innerHTML).toBe('');
  });
});
