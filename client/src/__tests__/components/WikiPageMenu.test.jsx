/*!
 * WikiPageMenu 단위 테스트
 * 설계 3절 권한 표대로 권한 없는 메뉴 항목을 숨기는지 본다.
 */

/* eslint-disable react/prop-types */

import React from 'react';
import { render, screen } from '@testing-library/react';

import WikiPageMenu from '../../components/wiki/WikiPageMenu';

let mockState;
const mockDispatch = jest.fn();

jest.mock('react-redux', () => ({
  useSelector: (selector) => selector(mockState),
  useDispatch: () => mockDispatch,
}));

jest.mock('react-i18next', () => ({
  useTranslation: () => [(key) => key],
}));

jest.mock('../../selectors', () => ({
  __esModule: true,
  default: {
    selectWikiPageById: (state) => state.page,
    selectCurrentUserId: (state) => state.userId,
    selectIsProjectWithIdExternalAccessibleForCurrentUser: (state) => state.isManager,
    makeSelectWikiTreeByProjectId: () => (state) => state.tree,
  },
}));

jest.mock('../../lib/custom-ui', () => ({
  Popup: {
    Header: ({ children }) => <div>{children}</div>,
    Content: ({ children }) => <div>{children}</div>,
  },
}));

const EDIT_ITEMS = ['common.wikiMovePage', 'common.wikiArchivePage'];
const OWNER_ITEMS = ['common.wikiPermission', 'common.wikiDeletePage'];
const ALWAYS_ITEMS = ['common.wikiCreateChildPage', 'common.wikiRevisions'];

const renderMenu = ({
  othersPermission = 'edit',
  creatorUserId = 'u2',
  isManager = false,
} = {}) => {
  const page = {
    id: 'w1',
    projectId: 'p1',
    type: 'markdown',
    title: 'Doc',
    othersPermission,
    creatorUserId,
    isArchived: false,
    version: 1,
  };

  mockState = {
    page,
    userId: 'u1',
    isManager,
    tree: { active: [{ page, children: [] }], archived: [] },
  };

  return render(<WikiPageMenu pageId="w1" onRevisionsOpen={jest.fn()} onClose={jest.fn()} />);
};

const expectItems = (keys, isPresent) => {
  keys.forEach((key) => {
    expect(Boolean(screen.queryByText(key))).toBe(isPresent);
  });
};

describe('WikiPageMenu', () => {
  it('다른 멤버 + read 문서: 편집·아카이브·권한·삭제 항목이 없다', () => {
    renderMenu({ othersPermission: 'read' });

    expectItems(ALWAYS_ITEMS, true);
    expectItems(EDIT_ITEMS, false);
    expectItems(OWNER_ITEMS, false);
  });

  it('다른 멤버 + edit 문서: 편집·아카이브는 있고 삭제·권한은 없다', () => {
    renderMenu({ othersPermission: 'edit' });

    expectItems(ALWAYS_ITEMS, true);
    expectItems(EDIT_ITEMS, true);
    expectItems(OWNER_ITEMS, false);
  });

  it('작성자: 잠근 문서라도 모두 있다', () => {
    renderMenu({ othersPermission: 'read', creatorUserId: 'u1' });

    expectItems([...ALWAYS_ITEMS, ...EDIT_ITEMS, ...OWNER_ITEMS], true);
  });

  it('관리자: 남의 잠근 문서라도 모두 있다', () => {
    renderMenu({ othersPermission: 'read', isManager: true });

    expectItems([...ALWAYS_ITEMS, ...EDIT_ITEMS, ...OWNER_ITEMS], true);
  });

  it('Markdown 문서에는 HTML 전용 항목이 없다', () => {
    renderMenu({ creatorUserId: 'u1' });

    expectItems(['common.wikiReplaceHtml', 'common.wikiDownloadOriginal'], false);
  });
});
