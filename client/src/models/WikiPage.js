/*!
 * Copyright (c) 2024 PLANKA Software GmbH
 * Licensed under the Fair Use License: https://github.com/plankanban/planka/blob/master/LICENSE.md
 */

import { attr, fk } from 'redux-orm';

import BaseModel from './BaseModel';
import ActionTypes from '../constants/ActionTypes';

// 본문 없는 요약을 반영한다. 판이 바뀌었으면 읽어 둔 본문은 낡았으므로 지운다.
// 늦게 도착한 옛 판(응답 순서 뒤바뀜)은 무시한다
const upsertWikiPage = (WikiPage, wikiPage) => {
  const current = WikiPage.withId(wikiPage.id);

  if (current && wikiPage.version < current.version) {
    return;
  }

  if (wikiPage.body !== undefined) {
    WikiPage.upsert({ ...wikiPage, isBodyLoaded: true });
    return;
  }

  const existing = WikiPage.withId(wikiPage.id);

  if (existing && existing.version !== wikiPage.version) {
    WikiPage.upsert({ ...wikiPage, body: undefined, isBodyLoaded: false });
    return;
  }

  WikiPage.upsert(existing ? wikiPage : { isBodyLoaded: false, ...wikiPage });
};

const upsertWikiPages = (WikiPage, wikiPages) => {
  (wikiPages || []).forEach((wikiPage) => upsertWikiPage(WikiPage, wikiPage));
};

// 문서 삭제 리듀서와 같은 정리: 딸린 첨부·카드 연결도 지운다
const deleteWithRelated = (wikiPageModel) => {
  wikiPageModel.attachments.delete();
  wikiPageModel.cardLinks.delete();
  wikiPageModel.delete();
};

// 목록 응답이 그 프로젝트의 전체 문서다. 응답에 없는 문서(끊긴 사이 지워짐 등)는 지운다
const replaceProjectWikiPages = (WikiPage, projectId, wikiPages) => {
  const ids = new Set(wikiPages.map(({ id }) => id));

  WikiPage.filter({ projectId })
    .toModelArray()
    .filter((wikiPageModel) => !ids.has(wikiPageModel.id))
    .forEach(deleteWithRelated);

  upsertWikiPages(WikiPage, wikiPages);
};

export default class extends BaseModel {
  static modelName = 'WikiPage';

  static fields = {
    id: attr(),
    parentId: attr(),
    type: attr(),
    title: attr(),
    othersPermission: attr(),
    position: attr(),
    version: attr(),
    isArchived: attr(),
    archivedAt: attr(),
    creatorUserId: attr(),
    createdAt: attr(),
    updatedAt: attr(),
    body: attr(),
    isBodyLoaded: attr({ getDefault: () => false }),
    linkedCards: attr(), // 문서를 받을 때만 채운다: [{ id, boardId, listId, name }]
    projectId: fk({
      to: 'Project',
      as: 'project',
      relatedName: 'wikiPages',
    }),
  };

  static reducer({ type, payload }, WikiPage) {
    switch (type) {
      case ActionTypes.LOCATION_CHANGE_HANDLE:
      case ActionTypes.CORE_INITIALIZE:
      case ActionTypes.BOARD_FETCH__SUCCESS:
      case ActionTypes.SOCKET_RECONNECT_HANDLE:
        upsertWikiPages(WikiPage, payload.wikiPages);

        break;
      case ActionTypes.WIKI_PAGES_FETCH__SUCCESS:
        replaceProjectWikiPages(WikiPage, payload.projectId, payload.wikiPages);

        break;
      case ActionTypes.CARD_WIKI_PAGE_LINK_CREATE_HANDLE:
        upsertWikiPages(WikiPage, payload.wikiPages);

        break;
      case ActionTypes.WIKI_PAGE_FETCH__SUCCESS:
      case ActionTypes.WIKI_PAGE_CREATE__SUCCESS:
      case ActionTypes.WIKI_PAGE_CREATE_HANDLE:
      case ActionTypes.WIKI_PAGE_UPDATE__SUCCESS:
      case ActionTypes.WIKI_PAGE_UPDATE_HANDLE:
        upsertWikiPage(WikiPage, payload.wikiPage);

        break;
      case ActionTypes.WIKI_PAGE_DELETE__SUCCESS:
      case ActionTypes.WIKI_PAGE_DELETE_HANDLE: {
        const wikiPageModel = WikiPage.withId(payload.wikiPage.id);

        if (wikiPageModel) {
          wikiPageModel.delete();
        }

        break;
      }
      default:
    }
  }
}
