/*!
 * Copyright (c) 2024 PLANKA Software GmbH
 * Licensed under the Fair Use License: https://github.com/plankanban/planka/blob/master/LICENSE.md
 */

import ActionTypes from '../constants/ActionTypes';

const fetchWikiPages = (projectId) => ({
  type: ActionTypes.WIKI_PAGES_FETCH,
  payload: { projectId },
});

fetchWikiPages.success = (projectId, wikiPages) => ({
  type: ActionTypes.WIKI_PAGES_FETCH__SUCCESS,
  payload: { projectId, wikiPages },
});

fetchWikiPages.failure = (projectId, error) => ({
  type: ActionTypes.WIKI_PAGES_FETCH__FAILURE,
  payload: { projectId, error },
});

const fetchWikiPage = (id) => ({
  type: ActionTypes.WIKI_PAGE_FETCH,
  payload: { id },
});

fetchWikiPage.success = (wikiPage, wikiPageAttachments) => ({
  type: ActionTypes.WIKI_PAGE_FETCH__SUCCESS,
  payload: { wikiPage, wikiPageAttachments },
});

fetchWikiPage.failure = (id, error) => ({
  type: ActionTypes.WIKI_PAGE_FETCH__FAILURE,
  payload: { id, error },
});

// 낙관적 반영이 없어 요청 액션은 로딩 표시용이다. HTML 만들기도 같은 성공·실패를 쓴다
const createWikiPage = (projectId) => ({
  type: ActionTypes.WIKI_PAGE_CREATE,
  payload: { projectId },
});

createWikiPage.success = (wikiPage) => ({
  type: ActionTypes.WIKI_PAGE_CREATE__SUCCESS,
  payload: { wikiPage },
});

createWikiPage.failure = (projectId, error) => ({
  type: ActionTypes.WIKI_PAGE_CREATE__FAILURE,
  payload: { projectId, error },
});

const handleWikiPageCreate = (wikiPage) => ({
  type: ActionTypes.WIKI_PAGE_CREATE_HANDLE,
  payload: { wikiPage },
});

// 수정·HTML 바꾸기·판 되돌리기가 같은 성공(전체 문서)·실패를 쓴다
const updateWikiPage = (id) => ({
  type: ActionTypes.WIKI_PAGE_UPDATE,
  payload: { id },
});

updateWikiPage.success = (wikiPage) => ({
  type: ActionTypes.WIKI_PAGE_UPDATE__SUCCESS,
  payload: { wikiPage },
});

updateWikiPage.failure = (id, error) => ({
  type: ActionTypes.WIKI_PAGE_UPDATE__FAILURE,
  payload: { id, error },
});

const handleWikiPageUpdate = (wikiPage) => ({
  type: ActionTypes.WIKI_PAGE_UPDATE_HANDLE,
  payload: { wikiPage },
});

const deleteWikiPage = (id) => ({
  type: ActionTypes.WIKI_PAGE_DELETE,
  payload: { id },
});

deleteWikiPage.success = (wikiPage) => ({
  type: ActionTypes.WIKI_PAGE_DELETE__SUCCESS,
  payload: { wikiPage },
});

deleteWikiPage.failure = (id, error) => ({
  type: ActionTypes.WIKI_PAGE_DELETE__FAILURE,
  payload: { id, error },
});

const handleWikiPageDelete = (wikiPage) => ({
  type: ActionTypes.WIKI_PAGE_DELETE_HANDLE,
  payload: { wikiPage },
});

const createWikiPageAttachment = (wikiPageId) => ({
  type: ActionTypes.WIKI_PAGE_ATTACHMENT_CREATE,
  payload: { wikiPageId },
});

createWikiPageAttachment.success = (wikiPageAttachment) => ({
  type: ActionTypes.WIKI_PAGE_ATTACHMENT_CREATE__SUCCESS,
  payload: { wikiPageAttachment },
});

createWikiPageAttachment.failure = (wikiPageId, error) => ({
  type: ActionTypes.WIKI_PAGE_ATTACHMENT_CREATE__FAILURE,
  payload: { wikiPageId, error },
});

const handleWikiPageAttachmentCreate = (wikiPageAttachment) => ({
  type: ActionTypes.WIKI_PAGE_ATTACHMENT_CREATE_HANDLE,
  payload: { wikiPageAttachment },
});

const updateWikiPageAttachment = (id) => ({
  type: ActionTypes.WIKI_PAGE_ATTACHMENT_UPDATE,
  payload: { id },
});

updateWikiPageAttachment.success = (wikiPageAttachment) => ({
  type: ActionTypes.WIKI_PAGE_ATTACHMENT_UPDATE__SUCCESS,
  payload: { wikiPageAttachment },
});

updateWikiPageAttachment.failure = (id, error) => ({
  type: ActionTypes.WIKI_PAGE_ATTACHMENT_UPDATE__FAILURE,
  payload: { id, error },
});

const handleWikiPageAttachmentUpdate = (wikiPageAttachment) => ({
  type: ActionTypes.WIKI_PAGE_ATTACHMENT_UPDATE_HANDLE,
  payload: { wikiPageAttachment },
});

const deleteWikiPageAttachment = (id) => ({
  type: ActionTypes.WIKI_PAGE_ATTACHMENT_DELETE,
  payload: { id },
});

deleteWikiPageAttachment.success = (wikiPageAttachment) => ({
  type: ActionTypes.WIKI_PAGE_ATTACHMENT_DELETE__SUCCESS,
  payload: { wikiPageAttachment },
});

deleteWikiPageAttachment.failure = (id, error) => ({
  type: ActionTypes.WIKI_PAGE_ATTACHMENT_DELETE__FAILURE,
  payload: { id, error },
});

const handleWikiPageAttachmentDelete = (wikiPageAttachment) => ({
  type: ActionTypes.WIKI_PAGE_ATTACHMENT_DELETE_HANDLE,
  payload: { wikiPageAttachment },
});

const createCardWikiPageLink = (cardId) => ({
  type: ActionTypes.CARD_WIKI_PAGE_LINK_CREATE,
  payload: { cardId },
});

createCardWikiPageLink.success = (cardWikiPageLink) => ({
  type: ActionTypes.CARD_WIKI_PAGE_LINK_CREATE__SUCCESS,
  payload: { cardWikiPageLink },
});

createCardWikiPageLink.failure = (cardId, error) => ({
  type: ActionTypes.CARD_WIKI_PAGE_LINK_CREATE__FAILURE,
  payload: { cardId, error },
});

// 연결된 문서 요약(wikiPages)이 함께 올 수 있다
const handleCardWikiPageLinkCreate = (cardWikiPageLink, wikiPages) => ({
  type: ActionTypes.CARD_WIKI_PAGE_LINK_CREATE_HANDLE,
  payload: { cardWikiPageLink, wikiPages },
});

const deleteCardWikiPageLink = (id) => ({
  type: ActionTypes.CARD_WIKI_PAGE_LINK_DELETE,
  payload: { id },
});

deleteCardWikiPageLink.success = (cardWikiPageLink) => ({
  type: ActionTypes.CARD_WIKI_PAGE_LINK_DELETE__SUCCESS,
  payload: { cardWikiPageLink },
});

deleteCardWikiPageLink.failure = (id, error) => ({
  type: ActionTypes.CARD_WIKI_PAGE_LINK_DELETE__FAILURE,
  payload: { id, error },
});

const handleCardWikiPageLinkDelete = (cardWikiPageLink) => ({
  type: ActionTypes.CARD_WIKI_PAGE_LINK_DELETE_HANDLE,
  payload: { cardWikiPageLink },
});

export default {
  fetchWikiPages,
  fetchWikiPage,
  createWikiPage,
  handleWikiPageCreate,
  updateWikiPage,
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
