/*!
 * Copyright (c) 2024 PLANKA Software GmbH
 * Licensed under the Fair Use License: https://github.com/plankanban/planka/blob/master/LICENSE.md
 */

import { call, put, select } from 'redux-saga/effects';
import toast from 'react-hot-toast';

import { push } from '../../../lib/redux-router';
import request from '../request';
import selectors from '../../../selectors';
import actions from '../../../actions';
import api from '../../../api';
import ErrorCodes from '../../../constants/ErrorCodes';
import Paths from '../../../constants/Paths';
import ToastTypes from '../../../constants/ToastTypes';

// 서버 오류 메시지 → 화면 안내 문구. 없는 메시지는 일반 안내로
const FAILURE_MESSAGE_KEYS = {
  'Invalid file name': 'common.wikiFileNameInvalid',
  'Invalid HTML file': 'common.wikiHtmlFileInvalid',
  'Body too large': 'common.wikiBodyTooLarge',
  'Wiki page changed': 'common.wikiChangedByOthers',
  'Wiki page has children': 'common.wikiPageHasChildren',
  'Not enough rights': 'common.wikiNotEnoughRights',
};

// 위키 작업이 실패하면 이유를 토스트로 알린다. 용량·크기 한도는 카드 첨부와 같은 토스트를 쓴다
export function* notifyWikiFailure(error) {
  const message = (error && error.message) || '';

  if (message === 'Storage limit reached') {
    yield call(toast, { type: ToastTypes.NOT_ENOUGH_STORAGE });
    return;
  }

  if (message.startsWith('Upload limit')) {
    yield call(toast, { type: ToastTypes.FILE_IS_TOO_BIG });
    return;
  }

  yield call(toast, {
    type: ToastTypes.WIKI_ACTION_FAILED,
    params: {
      messageKey: FAILURE_MESSAGE_KEYS[message] || 'common.wikiActionFailed',
    },
  });
}

// 낙관적 반영은 없다. 권한·버전 충돌이 흔한 영역이라 서버 응답으로만 상태를 바꾼다.

export function* fetchWikiPages(projectId) {
  yield put(actions.fetchWikiPages(projectId));

  let items;
  try {
    ({ items } = yield call(request, api.getWikiPages, projectId));
  } catch (error) {
    yield put(actions.fetchWikiPages.failure(projectId, error));
    return;
  }

  yield put(actions.fetchWikiPages.success(projectId, items));
}

export function* fetchWikiPage(id) {
  yield put(actions.fetchWikiPage(id));

  let wikiPage;
  let included;
  try {
    ({ item: wikiPage, included } = yield call(request, api.getWikiPage, id));
  } catch (error) {
    yield put(actions.fetchWikiPage.failure(id, error));
    return;
  }

  // 연결된 카드는 요청자가 볼 수 있는 것만 오고, 보드를 열지 않아도 그리도록 문서에 붙여 둔다
  yield put(
    actions.fetchWikiPage.success(
      { ...wikiPage, linkedCards: (included && included.cards) || [] },
      (included && included.attachments) || [],
    ),
  );
}

function* createWith(projectId, method, data) {
  let wikiPage;
  try {
    ({ item: wikiPage } = yield call(request, method, projectId, data));
  } catch (error) {
    yield put(actions.createWikiPage.failure(projectId, error));
    yield call(notifyWikiFailure, error);
    return;
  }

  yield put(actions.createWikiPage.success(wikiPage));
}

export function* createWikiPage(projectId, data) {
  yield* createWith(projectId, api.createWikiPage, data);
}

// 파일은 HTTP multipart 로 올린다
export function* createHtmlWikiPage(projectId, data) {
  yield* createWith(projectId, api.createHtmlWikiPage, data);
}

export function* handleWikiPageCreate(wikiPage) {
  yield put(actions.handleWikiPageCreate(wikiPage));
}

// 수정·HTML 바꾸기·되돌리기 공통: 성공하면 전체 문서로 바꾸고, 409 면 최신 문서를 다시 받는다.
// 편집기 저장(isConflictShownInline)의 409 는 편집기가 쓰던 글을 지키며 안내하므로 토스트를 띄우지 않는다
function* updateWith({ id, method, args, isConflictShownInline = false }) {
  let wikiPage;
  try {
    ({ item: wikiPage } = yield call(request, method, ...args));
  } catch (error) {
    yield put(actions.updateWikiPage.failure(id, error));

    const isConflict = !!error && error.code === ErrorCodes.CONFLICT;

    if (!(isConflict && isConflictShownInline)) {
      yield call(notifyWikiFailure, error);
    }

    if (isConflict) {
      yield call(fetchWikiPage, id);
    }

    return;
  }

  yield put(actions.updateWikiPage.success(wikiPage));
}

export function* updateWikiPage(id, data) {
  // 본문을 보내는 저장만 편집기에서 온다(제목 바꾸기·아카이브·권한은 메뉴에서)
  yield* updateWith({
    id,
    method: api.updateWikiPage,
    args: [id, data],
    isConflictShownInline: data.body !== undefined,
  });
}

export function* replaceWikiPageHtml(id, data) {
  yield* updateWith({ id, method: api.replaceWikiPageHtml, args: [id, data] });
}

export function* restoreWikiPageRevision(wikiPageId, revisionId, baseVersion) {
  yield* updateWith({
    id: wikiPageId,
    method: api.restoreWikiPageRevision,
    args: [revisionId, { baseVersion }],
  });
}

export function* handleWikiPageUpdate(wikiPage) {
  yield put(actions.handleWikiPageUpdate(wikiPage));
}

export function* deleteWikiPage(id) {
  // 지운 뒤에는 문서가 사라지므로 상위 문서를 먼저 기억해 둔다
  const page = yield select(selectors.selectWikiPageById, id);

  yield put(actions.deleteWikiPage(id));

  let wikiPage;
  try {
    ({ item: wikiPage } = yield call(request, api.deleteWikiPage, id));
  } catch (error) {
    yield put(actions.deleteWikiPage.failure(id, error));
    yield call(notifyWikiFailure, error);
    return;
  }

  yield put(actions.deleteWikiPage.success(wikiPage));

  // 보던 문서를 지웠으면 "문서를 찾을 수 없음" 대신 상위 문서(없으면 위키 첫 화면)로 옮긴다
  const { wikiPageId } = yield select(selectors.selectPath);

  if (page && wikiPageId === id) {
    // router 서비스의 goTo 와 같은 동작. router 를 들이면 core·i18n 까지 끌려와 가볍게 직접 쓴다
    yield put(
      push(
        page.parentId
          ? Paths.PROJECTS_WIKI_PAGE.replace(':id', page.projectId).replace(
              ':pageId',
              page.parentId,
            )
          : Paths.PROJECTS_WIKI.replace(':id', page.projectId),
      ),
    );
  }
}

export function* handleWikiPageDelete(wikiPage) {
  yield put(actions.handleWikiPageDelete(wikiPage));
}

export function* createWikiPageAttachment(wikiPageId, data) {
  yield put(actions.createWikiPageAttachment(wikiPageId));

  let wikiPageAttachment;
  try {
    ({ item: wikiPageAttachment } = yield call(
      request,
      api.createWikiPageAttachment,
      wikiPageId,
      data,
    ));
  } catch (error) {
    yield put(actions.createWikiPageAttachment.failure(wikiPageId, error));
    yield call(notifyWikiFailure, error);
    return;
  }

  yield put(actions.createWikiPageAttachment.success(wikiPageAttachment));
}

export function* handleWikiPageAttachmentCreate(wikiPageAttachment) {
  yield put(actions.handleWikiPageAttachmentCreate(wikiPageAttachment));
}

export function* updateWikiPageAttachment(id, data) {
  yield put(actions.updateWikiPageAttachment(id));

  let wikiPageAttachment;
  try {
    ({ item: wikiPageAttachment } = yield call(request, api.updateWikiPageAttachment, id, data));
  } catch (error) {
    yield put(actions.updateWikiPageAttachment.failure(id, error));
    yield call(notifyWikiFailure, error);
    return;
  }

  yield put(actions.updateWikiPageAttachment.success(wikiPageAttachment));
}

export function* handleWikiPageAttachmentUpdate(wikiPageAttachment) {
  yield put(actions.handleWikiPageAttachmentUpdate(wikiPageAttachment));
}

export function* deleteWikiPageAttachment(id) {
  yield put(actions.deleteWikiPageAttachment(id));

  let wikiPageAttachment;
  try {
    ({ item: wikiPageAttachment } = yield call(request, api.deleteWikiPageAttachment, id));
  } catch (error) {
    yield put(actions.deleteWikiPageAttachment.failure(id, error));
    yield call(notifyWikiFailure, error);
    return;
  }

  yield put(actions.deleteWikiPageAttachment.success(wikiPageAttachment));
}

export function* handleWikiPageAttachmentDelete(wikiPageAttachment) {
  yield put(actions.handleWikiPageAttachmentDelete(wikiPageAttachment));
}

export function* createCardWikiPageLink(cardId, wikiPageId) {
  yield put(actions.createCardWikiPageLink(cardId));

  let cardWikiPageLink;
  try {
    ({ item: cardWikiPageLink } = yield call(request, api.createCardWikiPageLink, cardId, {
      wikiPageId,
    }));
  } catch (error) {
    yield put(actions.createCardWikiPageLink.failure(cardId, error));
    yield call(notifyWikiFailure, error);
    return;
  }

  yield put(actions.createCardWikiPageLink.success(cardWikiPageLink));
}

export function* handleCardWikiPageLinkCreate(cardWikiPageLink, wikiPages) {
  yield put(actions.handleCardWikiPageLinkCreate(cardWikiPageLink, wikiPages));
}

export function* deleteCardWikiPageLink(id) {
  yield put(actions.deleteCardWikiPageLink(id));

  let cardWikiPageLink;
  try {
    ({ item: cardWikiPageLink } = yield call(request, api.deleteCardWikiPageLink, id));
  } catch (error) {
    yield put(actions.deleteCardWikiPageLink.failure(id, error));
    yield call(notifyWikiFailure, error);
    return;
  }

  yield put(actions.deleteCardWikiPageLink.success(cardWikiPageLink));
}

export function* handleCardWikiPageLinkDelete(cardWikiPageLink) {
  yield put(actions.handleCardWikiPageLinkDelete(cardWikiPageLink));
}

export default {
  fetchWikiPages,
  fetchWikiPage,
  createWikiPage,
  createHtmlWikiPage,
  handleWikiPageCreate,
  updateWikiPage,
  replaceWikiPageHtml,
  restoreWikiPageRevision,
  handleWikiPageUpdate,
  deleteWikiPage,
  handleWikiPageDelete,
  createWikiPageAttachment,
  handleWikiPageAttachmentCreate,
  updateWikiPageAttachment,
  handleWikiPageAttachmentUpdate,
  deleteWikiPageAttachment,
  handleWikiPageAttachmentDelete,
  createCardWikiPageLink,
  handleCardWikiPageLinkCreate,
  deleteCardWikiPageLink,
  handleCardWikiPageLinkDelete,
};
