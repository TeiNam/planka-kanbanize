/*!
 * 소켓 다시 연결 saga 테스트
 * 다시 연결할 때 새로 읽은 설정(config)도 넘겨, 끊긴 사이 다른 관리자가 바꾼 설정(GitHub 토큰 등)이 화면에 반영되는지 확인한다
 */

import { call } from 'redux-saga/effects';

import ActionTypes from '../../constants/ActionTypes';
import api from '../../api';
import request from '../../sagas/core/request';
import requests from '../../sagas/core/requests';
import { handleSocketReconnect } from '../../sagas/core/services/socket';
import { fetchWikiPage, fetchWikiPages } from '../../sagas/core/services/wiki-pages';

jest.mock('../../api', () => ({
  __esModule: true,
  default: { getBootstrap: jest.fn() },
}));

jest.mock('../../sagas/core/request', () => ({
  __esModule: true,
  default: jest.fn(),
}));

jest.mock('../../sagas/core/requests', () => ({
  __esModule: true,
  default: { fetchCore: jest.fn() },
}));

describe('handleSocketReconnect saga', () => {
  it('다시 연결하면 새로 읽은 설정도 넘긴다(끊긴 사이 바뀐 설정을 반영하게)', () => {
    const saga = handleSocketReconnect();
    saga.next(); // 지금 경로
    saga.next({ boardId: undefined }); // 지금 사용자
    saga.next('1'); // fetchCore 시작 알림

    expect(saga.next().value).toEqual(call(request, api.getBootstrap));
    expect(saga.next({ item: { instanceName: '우리 팀' } }).value).toEqual(
      call(requests.fetchCore),
    );

    const config = { instanceName: '우리 팀', smtpHost: null };
    const handled = saga.next({ config, user: { id: '1' } }).value;

    expect(handled.payload.action.type).toBe(ActionTypes.SOCKET_RECONNECT_HANDLE);
    expect(handled.payload.action.payload.config).toEqual(config);
  });

  it('다시 읽은 일정도 넘긴다(일정 리듀서가 다시 연결 때 일정을 비우므로, 안 넘기면 보드 캘린더 일정이 사라진다)', () => {
    const saga = handleSocketReconnect();
    saga.next();
    saga.next({ boardId: 'b1' });
    saga.next('1');
    saga.next();
    saga.next({ item: {} });

    const calendarEvents = [{ id: 'ce1', projectId: 'p1', name: 'Review' }];
    const handled = saga.next({ user: { id: '1' }, calendarEvents }).value;

    expect(handled.payload.action.payload.calendarEvents).toEqual(calendarEvents);
  });
});

describe('handleSocketReconnect saga - 위키', () => {
  it('다시 읽은 카드 위키 연결과 문서도 넘긴다(카드 연결 리듀서가 다시 연결 때 비우므로)', () => {
    const saga = handleSocketReconnect();
    saga.next();
    saga.next({ boardId: 'b1' });
    saga.next('1');
    saga.next();
    saga.next({ item: {} });

    const cardWikiPageLinks = [{ id: 'l1', cardId: 'c1', wikiPageId: 'w1' }];
    const wikiPages = [{ id: 'w1', projectId: 'p1' }];
    const handled = saga.next({ user: { id: '1' }, cardWikiPageLinks, wikiPages }).value;

    expect(handled.payload.action.payload.cardWikiPageLinks).toEqual(cardWikiPageLinks);
    expect(handled.payload.action.payload.wikiPages).toEqual(wikiPages);
  });

  it('위키 화면에서 다시 연결하면 목록과 열린 문서를 다시 받는다', () => {
    const saga = handleSocketReconnect();
    saga.next();
    saga.next({ projectId: 'p1', isWikiView: true, wikiPageId: 'w1' });
    saga.next('1');
    saga.next();
    saga.next({ item: {} });
    saga.next({ user: { id: '1' } }); // SOCKET_RECONNECT_HANDLE
    saga.next(); // 모달 확인

    expect(saga.next(true).value).toEqual(call(fetchWikiPages, 'p1'));
    expect(saga.next().value).toEqual(call(fetchWikiPage, 'w1'));
    expect(saga.next().done).toBe(true);
  });
});
