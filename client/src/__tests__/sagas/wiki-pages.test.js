/*!
 * 위키 사가 테스트: 낙관적 반영 없음, HTML 업로드는 http 경로
 */

import { call, put } from 'redux-saga/effects';

import actions from '../../actions';
import api from '../../api';
import request from '../../sagas/core/request';
import {
  updateWikiPage,
  createHtmlWikiPage,
  fetchWikiPage,
} from '../../sagas/core/services/wiki-pages';

jest.mock('../../api', () => ({
  __esModule: true,
  default: {
    updateWikiPage: jest.fn(),
    createHtmlWikiPage: jest.fn(),
    getWikiPage: jest.fn(),
  },
}));

jest.mock('../../sagas/core/request', () => ({
  __esModule: true,
  default: jest.fn(),
}));

jest.mock('../../sagas/core/services/router', () => ({
  __esModule: true,
  goTo: jest.fn(),
}));

jest.mock('../../sagas/core/requests', () => ({
  __esModule: true,
  default: {},
}));

describe('wiki-pages sagas', () => {
  it('updateWikiPage failure with 409 keeps no optimistic change', () => {
    // 편집기 저장(본문 포함): 409 안내는 편집기가 하므로 토스트 없이 최신 문서만 다시 받는다
    const saga = updateWikiPage('w1', { title: 'X', body: 'b', baseVersion: 1 });

    // 요청 전에 상태를 바꾸는 put 이 없다: 첫 yield 가 곧 API 호출이다
    expect(saga.next().value).toEqual(
      call(request, api.updateWikiPage, 'w1', { title: 'X', body: 'b', baseVersion: 1 }),
    );

    const error = { code: 'E_CONFLICT', message: 'Wiki page changed' };

    expect(saga.throw(error).value).toEqual(put(actions.updateWikiPage.failure('w1', error)));
    // 409 는 페이로드가 없으므로 최신 문서를 다시 받는다
    expect(saga.next().value).toEqual(call(fetchWikiPage, 'w1'));
    expect(saga.next().done).toBe(true);
  });

  it('성공 응답으로만 상태를 바꾼다', () => {
    const saga = updateWikiPage('w1', { title: 'X', baseVersion: 1 });
    saga.next();

    const wikiPage = { id: 'w1', version: 2 };

    expect(saga.next({ item: wikiPage }).value).toEqual(
      put(actions.updateWikiPage.success(wikiPage)),
    );
  });

  it('createHtmlWikiPage calls http upload', () => {
    const file = { name: 'a.html' };
    const saga = createHtmlWikiPage('p1', { file, title: 'T', parentId: null });

    expect(saga.next().value).toEqual(
      call(request, api.createHtmlWikiPage, 'p1', {
        file,
        title: 'T',
        parentId: null,
      }),
    );

    const wikiPage = { id: 'w2' };

    expect(saga.next({ item: wikiPage }).value).toEqual(
      put(actions.createWikiPage.success(wikiPage)),
    );
  });

  it('fetchWikiPage 는 included 의 첨부와 보이는 카드를 함께 저장한다', () => {
    const saga = fetchWikiPage('w1');

    expect(saga.next().value).toEqual(put(actions.fetchWikiPage('w1')));
    expect(saga.next().value).toEqual(call(request, api.getWikiPage, 'w1'));

    const attachment = { id: 'a1', wikiPageId: 'w1' };
    const card = { id: 'c1', boardId: 'b1', listId: 'l1', name: 'Card' };

    expect(
      saga.next({
        item: { id: 'w1', body: 'hi' },
        included: { attachments: [attachment], cardLinks: [], cards: [card], users: [] },
      }).value,
    ).toEqual(
      put(
        actions.fetchWikiPage.success({ id: 'w1', body: 'hi', linkedCards: [card] }, [attachment]),
      ),
    );
  });
});
