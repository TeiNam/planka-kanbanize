/*!
 * Copyright (c) 2024 PLANKA Software GmbH
 * Licensed under the Fair Use License: https://github.com/plankanban/planka/blob/master/LICENSE.md
 */

import { all, takeEvery } from 'redux-saga/effects';

import services from '../services';
import EntryActionTypes from '../../../constants/EntryActionTypes';

export default function* wikiPagesWatchers() {
  yield all([
    takeEvery(EntryActionTypes.WIKI_PAGES_FETCH, ({ payload: { projectId } }) =>
      services.fetchWikiPages(projectId),
    ),
    takeEvery(EntryActionTypes.WIKI_PAGE_FETCH, ({ payload: { id } }) =>
      services.fetchWikiPage(id),
    ),
    takeEvery(EntryActionTypes.WIKI_PAGE_CREATE, ({ payload: { projectId, data } }) =>
      services.createWikiPage(projectId, data),
    ),
    takeEvery(EntryActionTypes.WIKI_PAGE_HTML_CREATE, ({ payload: { projectId, data } }) =>
      services.createHtmlWikiPage(projectId, data),
    ),
    takeEvery(EntryActionTypes.WIKI_PAGE_CREATE_HANDLE, ({ payload: { wikiPage } }) =>
      services.handleWikiPageCreate(wikiPage),
    ),
    takeEvery(EntryActionTypes.WIKI_PAGE_UPDATE, ({ payload: { id, data } }) =>
      services.updateWikiPage(id, data),
    ),
    takeEvery(EntryActionTypes.WIKI_PAGE_HTML_REPLACE, ({ payload: { id, data } }) =>
      services.replaceWikiPageHtml(id, data),
    ),
    takeEvery(EntryActionTypes.WIKI_PAGE_UPDATE_HANDLE, ({ payload: { wikiPage } }) =>
      services.handleWikiPageUpdate(wikiPage),
    ),
    takeEvery(EntryActionTypes.WIKI_PAGE_DELETE, ({ payload: { id } }) =>
      services.deleteWikiPage(id),
    ),
    takeEvery(EntryActionTypes.WIKI_PAGE_DELETE_HANDLE, ({ payload: { wikiPage } }) =>
      services.handleWikiPageDelete(wikiPage),
    ),
    takeEvery(
      EntryActionTypes.WIKI_PAGE_REVISION_RESTORE,
      ({ payload: { wikiPageId, revisionId, baseVersion } }) =>
        services.restoreWikiPageRevision(wikiPageId, revisionId, baseVersion),
    ),
    takeEvery(EntryActionTypes.WIKI_PAGE_ATTACHMENT_CREATE, ({ payload: { wikiPageId, data } }) =>
      services.createWikiPageAttachment(wikiPageId, data),
    ),
    takeEvery(
      EntryActionTypes.WIKI_PAGE_ATTACHMENT_CREATE_HANDLE,
      ({ payload: { wikiPageAttachment } }) =>
        services.handleWikiPageAttachmentCreate(wikiPageAttachment),
    ),
    takeEvery(EntryActionTypes.WIKI_PAGE_ATTACHMENT_UPDATE, ({ payload: { id, data } }) =>
      services.updateWikiPageAttachment(id, data),
    ),
    takeEvery(
      EntryActionTypes.WIKI_PAGE_ATTACHMENT_UPDATE_HANDLE,
      ({ payload: { wikiPageAttachment } }) =>
        services.handleWikiPageAttachmentUpdate(wikiPageAttachment),
    ),
    takeEvery(EntryActionTypes.WIKI_PAGE_ATTACHMENT_DELETE, ({ payload: { id } }) =>
      services.deleteWikiPageAttachment(id),
    ),
    takeEvery(
      EntryActionTypes.WIKI_PAGE_ATTACHMENT_DELETE_HANDLE,
      ({ payload: { wikiPageAttachment } }) =>
        services.handleWikiPageAttachmentDelete(wikiPageAttachment),
    ),
    takeEvery(EntryActionTypes.CARD_WIKI_PAGE_LINK_CREATE, ({ payload: { cardId, wikiPageId } }) =>
      services.createCardWikiPageLink(cardId, wikiPageId),
    ),
    takeEvery(
      EntryActionTypes.CARD_WIKI_PAGE_LINK_CREATE_HANDLE,
      ({ payload: { cardWikiPageLink, wikiPages } }) =>
        services.handleCardWikiPageLinkCreate(cardWikiPageLink, wikiPages),
    ),
    takeEvery(EntryActionTypes.CARD_WIKI_PAGE_LINK_DELETE, ({ payload: { id } }) =>
      services.deleteCardWikiPageLink(id),
    ),
    takeEvery(
      EntryActionTypes.CARD_WIKI_PAGE_LINK_DELETE_HANDLE,
      ({ payload: { cardWikiPageLink } }) =>
        services.handleCardWikiPageLinkDelete(cardWikiPageLink),
    ),
  ]);
}
