/*!
 * WikiLinksSection 목록 받기 테스트(실제 redux-orm 상태)
 * boards/show 가 연결된 문서 요약을 넣어 두므로 개수로 판단하지 않고, 선택기를 처음 열 때 받는다.
 */

import React from 'react';
import { fireEvent, render, screen } from '@testing-library/react';

import orm from '../../orm';
import entryActions from '../../entry-actions';
import Paths from '../../constants/Paths';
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

// 연결 하나와 그 문서 요약만 ORM 에 있는 상태(boards/show 직후와 같음)
const createState = () => {
  const session = orm.session(orm.getEmptyState());

  session.User.create({ id: 'u1', name: 'T', role: 'boardUser' });
  session.Project.create({ id: 'p1', name: 'P' });
  session.Board.create({ id: 'b1', projectId: 'p1', name: 'B', position: 1 });
  session.BoardMembership.create({ id: 'bm1', boardId: 'b1', userId: 'u1', role: 'editor' });
  session.WikiPage.create({
    id: 'w1',
    projectId: 'p1',
    parentId: null,
    title: 'Linked',
    position: 1,
    isArchived: false,
  });
  session.CardWikiPageLink.create({ id: 'l1', cardId: 'c1', wikiPageId: 'w1' });

  return {
    orm: session.state,
    auth: { userId: 'u1' },
    router: { location: { pathname: Paths.PROJECTS_WIKI.replace(':id', 'p1') } },
  };
};

const fetchAction = entryActions.fetchWikiPages('p1');

describe('WikiLinksSection 목록 받기', () => {
  beforeEach(() => {
    mockDispatch.mockClear();
    mockState = createState();
  });

  it('연결이 이미 있어도 선택기를 처음 열 때 한 번 목록을 받는다', () => {
    render(<WikiLinksSection cardId="c1" canEdit />);

    expect(screen.getByText('Linked')).toBeTruthy();
    expect(mockDispatch).not.toHaveBeenCalledWith(fetchAction);

    fireEvent.click(screen.getByText('action.linkWikiPage'));

    expect(mockDispatch).toHaveBeenCalledWith(fetchAction);
    expect(mockDispatch).toHaveBeenCalledTimes(1);
  });

  it('읽기 전용이면 목록을 받지 않는다', () => {
    render(<WikiLinksSection cardId="c1" canEdit={false} />);

    expect(screen.getByText('Linked')).toBeTruthy();
    expect(mockDispatch).not.toHaveBeenCalled();
  });
});
