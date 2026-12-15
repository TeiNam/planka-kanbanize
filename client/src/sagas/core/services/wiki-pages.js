/*!
 * Copyright (c) 2024 PLANKA Software GmbH
 * Licensed under the Fair Use License: https://github.com/plankanban/planka/blob/master/LICENSE.md
 */

import { call, put } from 'redux-saga/effects';

import request from '../request';
import actions from '../../../actions';
import api from '../../../api';
import ErrorCodes from '../../../constants/ErrorCodes';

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

// 수정·HTML 바꾸기·되돌리기 공통: 성공하면 전체 문서로 바꾸고, 409 면 최신 문서를 다시 받는다
function* updateWith(id, method, ...args) {
  let wikiPage;
  try {
    ({ item: wikiPage } = yield call(request, method, ...args));
  } catch (error) {
    yield put(actions.updateWikiPage.failure(id, error));

    if (error && error.code === ErrorCodes.CONFLICT) {
      yield call(fetchWikiPage, id);
    }

    return;
  }

  yield put(actions.updateWikiPage.success(wikiPage));
}

export function* updateWikiPage(id, data) {
  yield* updateWith(id, api.updateWikiPage, id, data);
}

export function* replaceWikiPageHtml(id, data) {
  yield* updateWith(id, api.replaceWikiPageHtml, id, data);
}

export function* restoreWikiPageRevision(wikiPageId, revisionId, baseVersion) {
  yield* updateWith(wikiPageId, api.restoreWikiPageRevision, revisionId, { baseVersion });
}

export function* handleWikiPageUpdate(wikiPage) {
  yield put(actions.handleWikiPageUpdate(wikiPage));
}

export function* deleteWikiPage(id) {
  yield put(actions.deleteWikiPage(id));

  let wikiPage;
  try {
    ({ item: wikiPage } = yield call(request, api.deleteWikiPage, id));
  } catch (error) {
    yield put(actions.deleteWikiPage.failure(id, error));
    return;
  }

  yield put(actions.deleteWikiPage.success(wikiPage));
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
