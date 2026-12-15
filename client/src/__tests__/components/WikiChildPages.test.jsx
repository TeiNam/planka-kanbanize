/*!
 * WikiChildPages 단위 테스트: 문서 본문 아래에 바로 아래 하위 문서만 나열한다
 */

/* eslint-disable react/prop-types */

import React from 'react';
import { render, screen } from '@testing-library/react';

import WikiChildPages from '../../components/wiki/WikiChildPages';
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
  default: {
    makeSelectWikiTreeByProjectId: () => () => mockTree,
  },
}));

const mk = (id, extra = {}) => ({
  id,
  projectId: 'p1',
  title: `T-${id}`,
  type: 'markdown',
  ...extra,
});

describe('WikiChildPages', () => {
  it('바로 아래 하위 문서만 순서대로 링크로 보여 준다', () => {
    mockTree = {
      active: [
        {
          page: mk('r'),
          children: [
            { page: mk('a'), children: [{ page: mk('a1'), children: [] }] },
            { page: mk('b', { type: 'html' }), children: [] },
          ],
        },
      ],
      archived: [],
    };

    render(<WikiChildPages page={mk('r')} />);

    expect(screen.getByText('common.wikiChildPages')).toBeTruthy();
    const links = screen.getAllByRole('link');
    expect(links.map((link) => link.textContent)).toEqual(['T-a', 'T-b']);
    expect(links[0].getAttribute('href')).toBe(
      Paths.PROJECTS_WIKI_PAGE.replace(':id', 'p1').replace(':pageId', 'a'),
    );
  });

  it('아카이브된 문서의 하위도 보여 준다', () => {
    mockTree = {
      active: [],
      archived: [
        { page: mk('x', { isArchived: true }), children: [{ page: mk('y'), children: [] }] },
      ],
    };

    render(<WikiChildPages page={mk('x', { isArchived: true })} />);

    expect(screen.getByText('T-y')).toBeTruthy();
  });

  it('하위 문서가 없으면 아무것도 그리지 않는다', () => {
    mockTree = { active: [{ page: mk('r'), children: [] }], archived: [] };

    const { container } = render(<WikiChildPages page={mk('r')} />);

    expect(container.innerHTML).toBe('');
  });
});
