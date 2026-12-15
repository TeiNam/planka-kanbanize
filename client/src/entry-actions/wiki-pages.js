/*!
 * Copyright (c) 2024 PLANKA Software GmbH
 * Licensed under the Fair Use License: https://github.com/plankanban/planka/blob/master/LICENSE.md
 */

import EntryActionTypes from '../constants/EntryActionTypes';

const fetchWikiPages = (projectId) => ({
  type: EntryActionTypes.WIKI_PAGES_FETCH,
  payload: { projectId },
});

const fetchWikiPage = (id) => ({
  type: EntryActionTypes.WIKI_PAGE_FETCH,
  payload: { id },
});

// data: { title, body, parentId }
const createWikiPage = (projectId, data) => ({
  type: EntryActionTypes.WIKI_PAGE_CREATE,
  payload: { projectId, data },
});

// data: { file, title, parentId }
const createHtmlWikiPage = (projectId, data) => ({
  type: EntryActionTypes.WIKI_PAGE_HTML_CREATE,
  payload: { projectId, data },
});

const handleWikiPageCreate = (wikiPage) => ({
  type: EntryActionTypes.WIKI_PAGE_CREATE_HANDLE,
  payload: { wikiPage },
});

// title·body 를 바꿀 때만 data.baseVersion 을 싣는다
const updateWikiPage = (id, data) => ({
  type: EntryActionTypes.WIKI_PAGE_UPDATE,
  payload: { id, data },
});

// data: { file, baseVersion }
const replaceWikiPageHtml = (id, data) => ({
  type: EntryActionTypes.WIKI_PAGE_HTML_REPLACE,
  payload: { id, data },
});

const handleWikiPageUpdate = (wikiPage) => ({
  type: EntryActionTypes.WIKI_PAGE_UPDATE_HANDLE,
  payload: { wikiPage },
});

const deleteWikiPage = (id) => ({
  type: EntryActionTypes.WIKI_PAGE_DELETE,
  payload: { id },
});

const handleWikiPageDelete = (wikiPage) => ({
  type: EntryActionTypes.WIKI_PAGE_DELETE_HANDLE,
  payload: { wikiPage },
});

const restoreWikiPageRevision = (wikiPageId, revisionId, baseVersion) => ({
  type: EntryActionTypes.WIKI_PAGE_REVISION_RESTORE,
  payload: { wikiPageId, revisionId, baseVersion },
});

// data: { file, name }
const createWikiPageAttachment = (wikiPageId, data) => ({
  type: EntryActionTypes.WIKI_PAGE_ATTACHMENT_CREATE,
  payload: { wikiPageId, data },
});

const handleWikiPageAttachmentCreate = (wikiPageAttachment) => ({
  type: EntryActionTypes.WIKI_PAGE_ATTACHMENT_CREATE_HANDLE,
  payload: { wikiPageAttachment },
});

const updateWikiPageAttachment = (id, data) => ({
  type: EntryActionTypes.WIKI_PAGE_ATTACHMENT_UPDATE,
  payload: { id, data },
});

const handleWikiPageAttachmentUpdate = (wikiPageAttachment) => ({
  type: EntryActionTypes.WIKI_PAGE_ATTACHMENT_UPDATE_HANDLE,
  payload: { wikiPageAttachment },
});

const deleteWikiPageAttachment = (id) => ({
  type: EntryActionTypes.WIKI_PAGE_ATTACHMENT_DELETE,
  payload: { id },
});

const handleWikiPageAttachmentDelete = (wikiPageAttachment) => ({
  type: EntryActionTypes.WIKI_PAGE_ATTACHMENT_DELETE_HANDLE,
  payload: { wikiPageAttachment },
});

const createCardWikiPageLink = (cardId, wikiPageId) => ({
  type: EntryActionTypes.CARD_WIKI_PAGE_LINK_CREATE,
  payload: { cardId, wikiPageId },
});

const handleCardWikiPageLinkCreate = (cardWikiPageLink, wikiPages) => ({
  type: EntryActionTypes.CARD_WIKI_PAGE_LINK_CREATE_HANDLE,
  payload: { cardWikiPageLink, wikiPages },
});

const deleteCardWikiPageLink = (id) => ({
  type: EntryActionTypes.CARD_WIKI_PAGE_LINK_DELETE,
  payload: { id },
});

const handleCardWikiPageLinkDelete = (cardWikiPageLink) => ({
  type: EntryActionTypes.CARD_WIKI_PAGE_LINK_DELETE_HANDLE,
  payload: { cardWikiPageLink },
});

export default {
  fetchWikiPages,
  fetchWikiPage,
  createWikiPage,
  createHtmlWikiPage,
  handleWikiPageCreate,
  updateWikiPage,
  replaceWikiPageHtml,
  handleWikiPageUpdate,
  deleteWikiPage,
  handleWikiPageDelete,
  restoreWikiPageRevision,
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
