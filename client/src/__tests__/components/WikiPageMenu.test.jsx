/*!
 * WikiPageMenu 단위 테스트
 * 설계 3절 권한 표대로 권한 없는 메뉴 항목을 숨기는지 본다.
 */

/* eslint-disable react/prop-types */

import React from 'react';
import { fireEvent, render, screen } from '@testing-library/react';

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

  it('HTML 바꾸기는 팝업을 연 때의 판을 보내고, 그사이 새 판이 오면 막고 안내한다', () => {
    const page = {
      id: 'w1',
      projectId: 'p1',
      type: 'html',
      title: 'Report',
      othersPermission: 'edit',
      creatorUserId: 'u1',
      isArchived: false,
      version: 1,
    };
    mockState = {
      page,
      userId: 'u1',
      isManager: false,
      tree: { active: [{ page, children: [] }], archived: [] },
    };
    mockDispatch.mockClear();

    const { rerender } = render(
      <WikiPageMenu pageId="w1" onRevisionsOpen={jest.fn()} onClose={jest.fn()} />,
    );

    fireEvent.click(screen.getByText('common.wikiReplaceHtml'));

    const file = new File(['<p>x</p>'], 'r.html', { type: 'text/html' });
    fireEvent.change(screen.getByLabelText('common.wikiHtmlFile'), { target: { files: [file] } });

    // 파일을 고른 뒤 다른 사람이 새 판을 올렸다(소켓)
    mockState = { ...mockState, page: { ...page, version: 2 } };
    rerender(<WikiPageMenu pageId="w1" onRevisionsOpen={jest.fn()} onClose={jest.fn()} />);

    expect(screen.getByText('common.wikiEditConflict')).toBeTruthy();

    const saveButton = screen.getByText('action.save').closest('button');

    expect(saveButton.disabled).toBe(true);
    fireEvent.click(saveButton);
    expect(mockDispatch).not.toHaveBeenCalledWith(
      expect.objectContaining({
        payload: expect.objectContaining({ data: expect.objectContaining({ baseVersion: 2 }) }),
      }),
    );
  });

  it('HTML 바꾸기 저장은 팝업을 연 때의 baseVersion 을 싣는다', () => {
    const page = {
      id: 'w1',
      projectId: 'p1',
      type: 'html',
      title: 'Report',
      othersPermission: 'edit',
      creatorUserId: 'u1',
      isArchived: false,
      version: 5,
    };
    mockState = {
      page,
      userId: 'u1',
      isManager: false,
      tree: { active: [{ page, children: [] }], archived: [] },
    };
    mockDispatch.mockClear();

    render(<WikiPageMenu pageId="w1" onRevisionsOpen={jest.fn()} onClose={jest.fn()} />);

    fireEvent.click(screen.getByText('common.wikiReplaceHtml'));

    const file = new File(['<p>x</p>'], 'r.html', { type: 'text/html' });
    fireEvent.change(screen.getByLabelText('common.wikiHtmlFile'), { target: { files: [file] } });
    fireEvent.click(screen.getByText('action.save'));

    expect(mockDispatch).toHaveBeenCalledWith(
      expect.objectContaining({ payload: { id: 'w1', data: { file, baseVersion: 5 } } }),
    );
  });
  it('제목 바꾸기는 편집 권한이 있을 때만 있고, 연 때의 판과 새 제목을 보낸다', () => {
    renderMenu({ othersPermission: 'read' });
    expect(screen.queryByText('common.wikiRenamePage')).toBeNull();

    mockDispatch.mockClear();
    renderMenu({ creatorUserId: 'u1' });

    fireEvent.click(screen.getByText('common.wikiRenamePage'));

    const input = screen.getByLabelText('common.title');
    expect(input.value).toBe('Doc');

    fireEvent.change(input, { target: { value: '  새 제목  ' } });
    fireEvent.click(screen.getByText('action.save'));

    expect(mockDispatch).toHaveBeenCalledWith(
      expect.objectContaining({
        payload: { id: 'w1', data: { title: '새 제목', baseVersion: 1 } },
      }),
    );
  });

  it('제목이 비었거나 그대로면 저장하지 않는다', () => {
    mockDispatch.mockClear();
    renderMenu({ creatorUserId: 'u1' });

    fireEvent.click(screen.getByText('common.wikiRenamePage'));

    const saveButton = screen.getByText('action.save').closest('button');
    expect(saveButton.disabled).toBe(true);

    fireEvent.change(screen.getByLabelText('common.title'), { target: { value: '   ' } });
    expect(saveButton.disabled).toBe(true);
    fireEvent.click(saveButton);
    expect(mockDispatch).not.toHaveBeenCalled();
  });

  it('한글 조합을 끝내는 Enter 로는 저장하지 않고, 조합이 끝난 뒤의 Enter 로 저장한다', () => {
    mockDispatch.mockClear();
    renderMenu({ creatorUserId: 'u1' });

    fireEvent.click(screen.getByText('common.wikiRenamePage'));

    const input = screen.getByLabelText('common.title');
    fireEvent.change(input, { target: { value: '새 제목' } });
    fireEvent.keyDown(input, { key: 'Enter', isComposing: true });
    expect(mockDispatch).not.toHaveBeenCalled();

    fireEvent.keyDown(input, { key: 'Enter' });
    expect(mockDispatch).toHaveBeenCalledWith(
      expect.objectContaining({
        payload: { id: 'w1', data: { title: '새 제목', baseVersion: 1 } },
      }),
    );
  });
});
