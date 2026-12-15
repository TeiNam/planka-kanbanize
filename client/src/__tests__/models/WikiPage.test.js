/*!
 * WikiPage·WikiPageAttachment·CardWikiPageLink 리듀서 테스트
 */

import orm from '../../orm';
import WikiPage from '../../models/WikiPage';
import WikiPageAttachment from '../../models/WikiPageAttachment';
import CardWikiPageLink from '../../models/CardWikiPageLink';
import ActionTypes from '../../constants/ActionTypes';

const apply = (actions) => {
  const session = orm.session(orm.getEmptyState());

  actions.forEach((action) => {
    WikiPage.reducer(action, session.WikiPage, session);
    WikiPageAttachment.reducer(action, session.WikiPageAttachment, session);
    CardWikiPageLink.reducer(action, session.CardWikiPageLink, session);
  });

  return session;
};

const page = {
  id: 'w1',
  projectId: 'p1',
  title: 'T',
  version: 1,
  position: 1,
  isArchived: false,
};
const link = { id: 'l1', cardId: 'c1', wikiPageId: 'w1' };

describe('WikiPage 모델 리듀서', () => {
  it('upsert with newer version clears loaded body', () => {
    const session = apply([
      {
        type: ActionTypes.WIKI_PAGE_FETCH__SUCCESS,
        payload: { wikiPage: { ...page, body: 'hi' } },
      },
    ]);

    expect(session.WikiPage.withId('w1').ref).toMatchObject({
      body: 'hi',
      isBodyLoaded: true,
    });

    // 같은 판의 요약은 본문을 지키고, 새 판의 요약은 본문을 지운다
    WikiPage.reducer(
      {
        type: ActionTypes.WIKI_PAGE_UPDATE_HANDLE,
        payload: { wikiPage: { ...page, title: 'X' } },
      },
      session.WikiPage,
      session,
    );
    expect(session.WikiPage.withId('w1').ref).toMatchObject({
      body: 'hi',
      isBodyLoaded: true,
    });

    WikiPage.reducer(
      {
        type: ActionTypes.WIKI_PAGE_UPDATE_HANDLE,
        payload: { wikiPage: { ...page, version: 2 } },
      },
      session.WikiPage,
      session,
    );
    const { ref } = session.WikiPage.withId('w1');
    expect(ref.isBodyLoaded).toBe(false);
    expect(ref.body).toBeUndefined();
    expect(ref.version).toBe(2);
  });

  it('late detail response with an older version does not overwrite the newer page', () => {
    const session = apply([
      {
        type: ActionTypes.WIKI_PAGE_FETCH__SUCCESS,
        payload: { wikiPage: { ...page, version: 2, title: 'New', body: 'new' } },
      },
      {
        type: ActionTypes.WIKI_PAGE_FETCH__SUCCESS,
        payload: { wikiPage: { ...page, version: 1, title: 'Old', body: 'old' } },
      },
    ]);

    expect(session.WikiPage.withId('w1').ref).toMatchObject({
      version: 2,
      title: 'New',
      body: 'new',
      isBodyLoaded: true,
    });
  });

  it('WIKI_PAGES_FETCH__SUCCESS removes pages of that project missing from the list', () => {
    const gone = { ...page, id: 'w2' };
    const otherProject = { ...page, id: 'w3', projectId: 'p2' };
    const session = apply([
      {
        type: ActionTypes.WIKI_PAGES_FETCH__SUCCESS,
        payload: { projectId: 'p1', wikiPages: [page, gone] },
      },
      {
        type: ActionTypes.WIKI_PAGES_FETCH__SUCCESS,
        payload: { projectId: 'p2', wikiPages: [otherProject] },
      },
      {
        type: ActionTypes.WIKI_PAGE_ATTACHMENT_CREATE_HANDLE,
        payload: { wikiPageAttachment: { id: 'a2', wikiPageId: 'w2', name: 'f' } },
      },
      {
        type: ActionTypes.CARD_WIKI_PAGE_LINK_CREATE_HANDLE,
        payload: { cardWikiPageLink: { id: 'l2', cardId: 'c1', wikiPageId: 'w2' } },
      },
      {
        type: ActionTypes.WIKI_PAGES_FETCH__SUCCESS,
        payload: { projectId: 'p1', wikiPages: [page] },
      },
    ]);

    expect(
      session.WikiPage.all()
        .toRefArray()
        .map(({ id }) => id),
    ).toEqual(['w1', 'w3']);
    expect(session.WikiPageAttachment.withId('a2')).toBeNull();
    expect(session.CardWikiPageLink.withId('l2')).toBeNull();
  });

  it('BOARD_FETCH__SUCCESS stores cardWikiPageLinks and wikiPages', () => {
    const session = apply([
      {
        type: ActionTypes.BOARD_FETCH__SUCCESS,
        payload: { wikiPages: [page], cardWikiPageLinks: [link] },
      },
    ]);

    expect(session.WikiPage.all().toRefArray()).toHaveLength(1);
    expect(session.CardWikiPageLink.all().toRefArray()).toEqual([link]);
  });

  it('LOCATION_CHANGE_HANDLE stores the same', () => {
    const session = apply([
      {
        type: ActionTypes.LOCATION_CHANGE_HANDLE,
        payload: { wikiPages: [page], cardWikiPageLinks: [link] },
      },
    ]);

    expect(session.WikiPage.all().toRefArray()).toHaveLength(1);
    expect(session.CardWikiPageLink.all().toRefArray()).toEqual([link]);
  });

  it('삭제하면 문서와 그 첨부·카드 연결이 함께 사라진다', () => {
    const session = apply([
      {
        type: ActionTypes.WIKI_PAGES_FETCH__SUCCESS,
        payload: { wikiPages: [page] },
      },
      {
        type: ActionTypes.WIKI_PAGE_ATTACHMENT_CREATE_HANDLE,
        payload: {
          wikiPageAttachment: { id: 'a1', wikiPageId: 'w1', name: 'f' },
        },
      },
      {
        type: ActionTypes.CARD_WIKI_PAGE_LINK_CREATE_HANDLE,
        payload: { cardWikiPageLink: link },
      },
      {
        type: ActionTypes.WIKI_PAGE_DELETE_HANDLE,
        payload: { wikiPage: page },
      },
    ]);

    expect(session.WikiPage.all().count()).toBe(0);
    expect(session.WikiPageAttachment.all().count()).toBe(0);
    expect(session.CardWikiPageLink.all().count()).toBe(0);
  });

  it('카드 연결 소켓 이벤트는 함께 온 문서도 저장한다', () => {
    const session = apply([
      {
        type: ActionTypes.CARD_WIKI_PAGE_LINK_CREATE_HANDLE,
        payload: { cardWikiPageLink: link, wikiPages: [page] },
      },
    ]);

    expect(session.WikiPage.withId('w1')).toBeTruthy();
    expect(session.CardWikiPageLink.withId('l1')).toBeTruthy();
  });

  it('문서를 받으면 함께 온 첨부가 그 문서의 첨부 목록이 되고 연결된 카드가 문서에 붙는다', () => {
    const stale = { id: 'a0', wikiPageId: 'w1', name: 'old.png' };
    const fresh = { id: 'a1', wikiPageId: 'w1', name: 'spec.pdf' };
    const other = { id: 'a9', wikiPageId: 'w2', name: 'other.pdf' };

    const session = apply([
      {
        type: ActionTypes.WIKI_PAGE_ATTACHMENT_CREATE_HANDLE,
        payload: { wikiPageAttachment: stale },
      },
      {
        type: ActionTypes.WIKI_PAGE_ATTACHMENT_CREATE_HANDLE,
        payload: { wikiPageAttachment: other },
      },
      {
        type: ActionTypes.WIKI_PAGE_FETCH__SUCCESS,
        payload: {
          wikiPage: { ...page, body: 'hi', linkedCards: [{ id: 'c1', name: 'Card' }] },
          wikiPageAttachments: [fresh],
        },
      },
    ]);

    expect(session.WikiPageAttachment.filter({ wikiPageId: 'w1' }).toRefArray()).toEqual([
      expect.objectContaining(fresh),
    ]);
    expect(session.WikiPageAttachment.withId('a9')).toBeTruthy();
    expect(session.WikiPage.withId('w1').ref.linkedCards).toEqual([{ id: 'c1', name: 'Card' }]);
  });
});

describe('새로고침·재연결 payload', () => {
  const included = { wikiPages: [page], cardWikiPageLinks: [link] };

  it('CORE_INITIALIZE payload 의 위키 문서와 카드 연결을 저장한다', () => {
    const session = apply([{ type: ActionTypes.CORE_INITIALIZE, payload: included }]);

    expect(session.WikiPage.all().count()).toBe(1);
    expect(session.CardWikiPageLink.all().toRefArray()).toEqual([link]);
  });

  it('SOCKET_RECONNECT_HANDLE 은 카드 연결을 비우지 않고 payload 로 바꾼다', () => {
    const session = apply([
      {
        type: ActionTypes.CARD_WIKI_PAGE_LINK_CREATE_HANDLE,
        payload: { cardWikiPageLink: { id: 'old', cardId: 'c9', wikiPageId: 'w1' } },
      },
      { type: ActionTypes.SOCKET_RECONNECT_HANDLE, payload: included },
    ]);

    expect(session.CardWikiPageLink.all().toRefArray()).toEqual([link]);
    expect(session.WikiPage.withId('w1')).toBeTruthy();
  });
});
