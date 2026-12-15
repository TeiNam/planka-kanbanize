/*!
 * 위키 사가 피드백 테스트: 실패하면 이유를 토스트로 알리고, 보던 문서를 지우면 상위로 옮긴다
 */

import { runSaga } from 'redux-saga';
import toast from 'react-hot-toast';

import request from '../../sagas/core/request';
import selectors from '../../selectors';
import { HISTORY_METHOD_CALL, push } from '../../lib/redux-router';
import ActionTypes from '../../constants/ActionTypes';
import Paths from '../../constants/Paths';
import ToastTypes from '../../constants/ToastTypes';
import {
  createHtmlWikiPage,
  createWikiPageAttachment,
  deleteWikiPage,
  replaceWikiPageHtml,
  restoreWikiPageRevision,
  updateWikiPage,
} from '../../sagas/core/services/wiki-pages';

jest.mock('react-hot-toast', () => ({
  __esModule: true,
  default: jest.fn(),
}));

jest.mock('../../api', () => ({
  __esModule: true,
  default: {
    createHtmlWikiPage: jest.fn(),
    createWikiPageAttachment: jest.fn(),
    deleteWikiPage: jest.fn(),
    getWikiPage: jest.fn(),
    replaceWikiPageHtml: jest.fn(),
    restoreWikiPageRevision: jest.fn(),
    updateWikiPage: jest.fn(),
  },
}));

jest.mock('../../sagas/core/request', () => ({
  __esModule: true,
  default: jest.fn(),
}));

jest.mock('../../sagas/core/requests', () => ({
  __esModule: true,
  default: {},
}));

jest.mock('../../selectors', () => ({
  __esModule: true,
  default: {
    selectPath: jest.fn(),
    selectWikiPageById: jest.fn(),
  },
}));

const runToEnd = (saga, ...args) => {
  const dispatched = [];
  const task = runSaga(
    { dispatch: (action) => dispatched.push(action), getState: () => ({}) },
    saga,
    ...args,
  );
  return task.toPromise().then(() => dispatched);
};

// 디스패치된 화면 이동만 골라낸다
const navigations = (dispatched) => dispatched.filter(({ type }) => type === HISTORY_METHOD_CALL);

const failWith = (code, message) => {
  request.mockImplementation(() => {
    throw Object.assign(new Error(message), { code, message });
  });
};

const wikiToast = (messageKey) => ({
  type: ToastTypes.WIKI_ACTION_FAILED,
  params: { messageKey },
});

describe('wiki-pages saga feedback', () => {
  beforeEach(() => {
    jest.clearAllMocks();
  });

  it('HTML 만들기가 이름 때문에 거절되면 이유를 알린다', async () => {
    failWith('E_UNPROCESSABLE_ENTITY', 'Invalid file name');

    await runToEnd(createHtmlWikiPage, 'p1', { file: {}, title: '' });

    expect(toast).toHaveBeenCalledWith(wikiToast('common.wikiFileNameInvalid'));
  });

  it('저장 용량이 차서 거절되면 기존 용량 부족 토스트를 쓴다', async () => {
    failWith('E_UNPROCESSABLE_ENTITY', 'Storage limit reached');

    await runToEnd(createWikiPageAttachment, 'w1', { file: {}, name: 'a.txt' });

    expect(toast).toHaveBeenCalledWith({ type: ToastTypes.NOT_ENOUGH_STORAGE });
  });

  it('HTML 바꾸기·되돌리기가 409 면 남이 먼저 고쳤다고 알린다', async () => {
    failWith('E_CONFLICT', 'Wiki page changed');

    await runToEnd(replaceWikiPageHtml, 'w1', { file: {}, baseVersion: 1 });
    await runToEnd(restoreWikiPageRevision, 'w1', 'r1', 1);

    expect(toast).toHaveBeenCalledTimes(2);
    expect(toast).toHaveBeenCalledWith(wikiToast('common.wikiChangedByOthers'));
  });

  it('편집기 저장의 409 는 편집기가 안내하므로 토스트를 띄우지 않는다', async () => {
    failWith('E_CONFLICT', 'Wiki page changed');

    await runToEnd(updateWikiPage, 'w1', {
      title: 'X',
      body: 'b',
      baseVersion: 1,
    });

    expect(toast).not.toHaveBeenCalled();
  });

  it('제목 바꾸기(본문 없음)의 409 는 토스트로 알린다', async () => {
    failWith('E_CONFLICT', 'Wiki page changed');

    await runToEnd(updateWikiPage, 'w1', { title: 'X', baseVersion: 1 });

    expect(toast).toHaveBeenCalledWith(wikiToast('common.wikiChangedByOthers'));
  });

  it('알 수 없는 실패도 일반 안내를 띄운다', async () => {
    failWith('E_UNKNOWN', 'boom');

    await runToEnd(updateWikiPage, 'w1', { isArchived: true });

    expect(toast).toHaveBeenCalledWith(wikiToast('common.wikiActionFailed'));
  });

  it('보던 문서를 지우면 상위 문서로 옮긴다', async () => {
    selectors.selectWikiPageById.mockReturnValue({
      id: 'w2',
      projectId: 'p1',
      parentId: 'w1',
    });
    selectors.selectPath.mockReturnValue({ wikiPageId: 'w2' });
    request.mockReturnValue({
      item: { id: 'w2', projectId: 'p1', parentId: 'w1' },
    });

    const dispatched = await runToEnd(deleteWikiPage, 'w2');

    expect(dispatched.map(({ type }) => type)).toContain(ActionTypes.WIKI_PAGE_DELETE__SUCCESS);
    expect(dispatched).toContainEqual(
      push(Paths.PROJECTS_WIKI_PAGE.replace(':id', 'p1').replace(':pageId', 'w1')),
    );
  });

  it('지우는 사이 상위가 바뀌었으면 서버가 돌려준 상위 문서로 옮긴다', async () => {
    selectors.selectWikiPageById.mockReturnValue({ id: 'w2', projectId: 'p1', parentId: 'w1' });
    selectors.selectPath.mockReturnValue({ wikiPageId: 'w2' });
    request.mockReturnValue({ item: { id: 'w2', projectId: 'p1', parentId: 'w3' } });

    expect(await runToEnd(deleteWikiPage, 'w2')).toContainEqual(
      push(Paths.PROJECTS_WIKI_PAGE.replace(':id', 'p1').replace(':pageId', 'w3')),
    );
  });

  it('최상위 문서를 지우면 위키 첫 화면으로, 다른 문서를 보고 있으면 그대로 둔다', async () => {
    selectors.selectWikiPageById.mockReturnValue({
      id: 'w1',
      projectId: 'p1',
      parentId: null,
    });
    selectors.selectPath.mockReturnValue({ wikiPageId: 'w1' });
    request.mockReturnValue({
      item: { id: 'w1', projectId: 'p1', parentId: null },
    });

    expect(await runToEnd(deleteWikiPage, 'w1')).toContainEqual(
      push(Paths.PROJECTS_WIKI.replace(':id', 'p1')),
    );

    selectors.selectPath.mockReturnValue({ wikiPageId: 'w9' });

    expect(navigations(await runToEnd(deleteWikiPage, 'w1'))).toEqual([]);
  });

  it('삭제가 실패하면 그 자리에 머물고 이유를 알린다', async () => {
    selectors.selectWikiPageById.mockReturnValue({
      id: 'w1',
      projectId: 'p1',
      parentId: null,
    });
    selectors.selectPath.mockReturnValue({ wikiPageId: 'w1' });
    failWith('E_CONFLICT', 'Wiki page has children');

    expect(navigations(await runToEnd(deleteWikiPage, 'w1'))).toEqual([]);
    expect(toast).toHaveBeenCalledWith(wikiToast('common.wikiPageHasChildren'));
  });
});
