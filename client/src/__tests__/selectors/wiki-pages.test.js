/*!
 * 위키 셀렉터 테스트 (트리·아카이브 상속·카드 연결)
 */

import orm from '../../orm';
import {
  makeSelectWikiTreeByProjectId,
  makeSelectLinkableWikiPagesByProjectId,
  makeSelectCardWikiPageLinksByCardId,
  makeSelectAttachmentsByWikiPageId,
  selectWikiPageById,
} from '../../selectors/wiki-pages';

const mk = (id, parentId, position, isArchived = false) => ({
  id,
  projectId: 'p1',
  parentId,
  position,
  isArchived,
  title: id,
});

const createState = (pages) => {
  const session = orm.session(orm.getEmptyState());

  session.Project.create({ id: 'p1', name: 'P' });
  pages.forEach((page) => session.WikiPage.create(page));

  return { orm: session.state };
};

const ids = (nodes) => nodes.map(({ page }) => page.id);

describe('wiki-pages selectors', () => {
  it('siblings sorted by position', () => {
    const state = createState([
      mk('b', null, 2),
      mk('a', null, 1),
      mk('c', 'a', 2),
      mk('d', 'a', 1),
    ]);
    const { active } = makeSelectWikiTreeByProjectId()(state, 'p1');

    expect(ids(active)).toEqual(['a', 'b']);
    expect(ids(active[0].children)).toEqual(['d', 'c']);
  });

  it('descendants of archived page are effectively archived', () => {
    const state = createState([mk('a', null, 1, true), mk('b', 'a', 1), mk('c', null, 2)]);
    const { active, archived } = makeSelectWikiTreeByProjectId()(state, 'p1');

    expect(ids(active)).toEqual(['c']);
    expect(ids(archived)).toEqual(['a']);
    expect(ids(archived[0].children)).toEqual(['b']);
  });

  it('archived non-root page is cut out of the active tree into the archived group', () => {
    const state = createState([mk('r', null, 1), mk('a', 'r', 1, true), mk('b', 'a', 1)]);
    const { active, archived } = makeSelectWikiTreeByProjectId()(state, 'p1');

    expect(ids(active)).toEqual(['r']);
    expect(active[0].children).toEqual([]);
    expect(ids(archived)).toEqual(['a']);
    expect(ids(archived[0].children)).toEqual(['b']);
  });

  it('linkable pages exclude effectively archived', () => {
    const state = createState([mk('a', null, 1, true), mk('b', 'a', 1), mk('c', null, 2)]);

    expect(makeSelectLinkableWikiPagesByProjectId()(state, 'p1').map(({ id }) => id)).toEqual([
      'c',
    ]);
  });

  it('카드 연결은 문서와 함께 돌려주고 문서가 없는 연결은 뺀다', () => {
    const state = createState([mk('a', null, 1)]);
    const session = orm.session(state.orm);

    session.CardWikiPageLink.create({
      id: 'l1',
      cardId: 'c1',
      wikiPageId: 'a',
    });
    session.CardWikiPageLink.create({
      id: 'l2',
      cardId: 'c1',
      wikiPageId: 'gone',
    });

    const result = makeSelectCardWikiPageLinksByCardId()({ orm: session.state }, 'c1');

    expect(result.map(({ link, page }) => [link.id, page.id])).toEqual([['l1', 'a']]);
  });

  it('문서 한 건과 첨부 목록', () => {
    const state = createState([mk('a', null, 1)]);
    const session = orm.session(state.orm);

    session.WikiPageAttachment.create({ id: 'x1', wikiPageId: 'a', name: 'n' });

    expect(selectWikiPageById({ orm: session.state }, 'a').id).toBe('a');
    expect(selectWikiPageById({ orm: session.state }, 'zz')).toBeNull();
    expect(
      makeSelectAttachmentsByWikiPageId()({ orm: session.state }, 'a').map(({ id }) => id),
    ).toEqual(['x1']);
  });
});
