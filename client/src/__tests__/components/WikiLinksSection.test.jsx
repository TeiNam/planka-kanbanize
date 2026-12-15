/*!
 * WikiLinksSection 단위 테스트
 * 카드 창 "관련 문서" 칸: 목록, 편집 권한, 선택 목록 필터, 연결 생성을 본다.
 */

import React from 'react';
import { render, screen, fireEvent } from '@testing-library/react';

import WikiLinksSection from '../../components/cards/WikiLinksSection';

let mockState;
const mockDispatch = jest.fn();

jest.mock('react-redux', () => ({
  useSelector: (selector) => selector(mockState),
  useDispatch: () => mockDispatch,
}));

jest.mock('react-i18next', () => ({
  useTranslation: () => [(key) => key],
}));

jest.mock('../../lib/redux-router', () => ({
  push: (to) => ({ type: 'PUSH', to }),
}));

jest.mock('../../selectors', () => ({
  __esModule: true,
  default: {
    selectCurrentProject: (state) => state.project,
    makeSelectCardWikiPageLinksByCardId: () => (state) => state.links,
    makeSelectLinkableWikiPagesByProjectId: () => (state) => state.linkable,
    makeSelectEffectivelyArchivedWikiPageIdsByProjectId: () => (state) => state.archivedIds,
    makeSelectWikiPageCountByProjectId: () => (state) => state.count,
  },
}));

const page = (id, title, extra = {}) => ({ id, title, projectId: 'p1', ...extra });

const setup = ({ canEdit, linked, linkable, archivedIds = [], count = 3 }) => {
  mockState = {
    project: { id: 'p1' },
    links: linked.map((p) => ({ link: { id: `l-${p.id}`, wikiPageId: p.id }, page: p })),
    linkable,
    archivedIds: new Set(archivedIds),
    count,
  };

  return render(<WikiLinksSection cardId="c1" canEdit={canEdit} />);
};

describe('WikiLinksSection', () => {
  beforeEach(() => mockDispatch.mockClear());

  it('shows linked page titles', () => {
    setup({
      canEdit: false,
      linked: [page('w1', 'Alpha'), page('w2', 'Beta', { parentId: 'w9' })],
      linkable: [],
      archivedIds: ['w2'],
    });

    expect(screen.getByText('Alpha')).toBeTruthy();
    expect(screen.getByText('Beta')).toBeTruthy();
    expect(screen.getAllByText('common.wikiArchived')).toHaveLength(1);
  });

  it('hides link controls without canEdit', () => {
    setup({ canEdit: false, linked: [page('w1', 'Alpha')], linkable: [page('w3', 'Gamma')] });

    expect(screen.queryByText('action.linkWikiPage')).toBeNull();
    expect(screen.queryByLabelText('action.unlinkWikiPage')).toBeNull();
  });

  it('picker excludes already linked and effectively archived pages', () => {
    // linkable 셀렉터는 이미 아카이브를 뺐으므로, 연결된 문서만 추가로 빠져야 한다
    setup({
      canEdit: true,
      linked: [page('w1', 'Alpha')],
      linkable: [page('w1', 'Alpha'), page('w3', 'Gamma')],
    });

    fireEvent.click(screen.getByText('action.linkWikiPage'));

    const options = screen.getAllByRole('option').map((o) => o.textContent);
    expect(options).toEqual(['Gamma']);
  });

  it('choosing a page dispatches createCardWikiPageLink(cardId, pageId)', () => {
    setup({ canEdit: true, linked: [], linkable: [page('w3', 'Gamma')] });

    fireEvent.click(screen.getByText('action.linkWikiPage'));
    fireEvent.click(screen.getByRole('option', { name: 'Gamma' }));

    expect(mockDispatch).toHaveBeenCalledWith(
      expect.objectContaining({
        payload: { cardId: 'c1', wikiPageId: 'w3' },
      }),
    );
  });
});
