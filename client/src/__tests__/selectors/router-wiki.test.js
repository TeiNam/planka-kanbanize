/*!
 * 위키 주소의 selectPath 테스트
 */

import orm from '../../orm';
import { selectPath } from '../../selectors/router';
import Paths from '../../constants/Paths';

const createState = (pathname) => {
  const session = orm.session(orm.getEmptyState());

  session.User.create({ id: 'u1', name: 'T', role: 'boardUser' });
  session.Project.create({ id: 'p1', name: 'P' });
  session.Board.create({ id: 'b1', projectId: 'p1', name: 'B', position: 1 });
  session.BoardMembership.create({
    id: 'bm1',
    boardId: 'b1',
    userId: 'u1',
    role: 'editor',
  });
  session.Project.create({ id: 'p2', name: 'Other' });

  return {
    orm: session.state,
    auth: { userId: 'u1' },
    router: { location: { pathname } },
  };
};

describe('selectPath - 위키 주소', () => {
  it('selectPath returns isWikiView and wikiPageId', () => {
    expect(selectPath(createState(Paths.PROJECTS_WIKI.replace(':id', 'p1')))).toEqual({
      projectId: 'p1',
      isWikiView: true,
      wikiPageId: null,
    });
    expect(
      selectPath(
        createState(Paths.PROJECTS_WIKI_PAGE.replace(':id', 'p1').replace(':pageId', 'w9')),
      ),
    ).toEqual({ projectId: 'p1', isWikiView: true, wikiPageId: 'w9' });
  });

  it('못 보는 프로젝트의 위키는 숨긴다', () => {
    expect(selectPath(createState(Paths.PROJECTS_WIKI.replace(':id', 'p2')))).toEqual({
      projectId: null,
    });
  });
});
