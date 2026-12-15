/*!
 * Copyright (c) 2024 PLANKA Software GmbH
 * Licensed under the Fair Use License: https://github.com/plankanban/planka/blob/master/LICENSE.md
 */

import { attr, fk } from 'redux-orm';

import BaseModel from './BaseModel';
import ActionTypes from '../constants/ActionTypes';

export default class extends BaseModel {
  static modelName = 'WikiPageAttachment';

  static fields = {
    id: attr(),
    name: attr(),
    data: attr(),
    creatorUserId: attr(),
    createdAt: attr(),
    wikiPageId: fk({
      to: 'WikiPage',
      as: 'wikiPage',
      relatedName: 'attachments',
    }),
  };

  static reducer({ type, payload }, WikiPageAttachment) {
    switch (type) {
      case ActionTypes.WIKI_PAGE_ATTACHMENT_CREATE__SUCCESS:
      case ActionTypes.WIKI_PAGE_ATTACHMENT_CREATE_HANDLE:
      case ActionTypes.WIKI_PAGE_ATTACHMENT_UPDATE__SUCCESS:
      case ActionTypes.WIKI_PAGE_ATTACHMENT_UPDATE_HANDLE:
        WikiPageAttachment.upsert(payload.wikiPageAttachment);

        break;
      case ActionTypes.WIKI_PAGE_ATTACHMENT_DELETE__SUCCESS:
      case ActionTypes.WIKI_PAGE_ATTACHMENT_DELETE_HANDLE: {
        const model = WikiPageAttachment.withId(payload.wikiPageAttachment.id);

        if (model) {
          model.delete();
        }

        break;
      }
      // 문서가 지워지면 딸린 첨부도 사라진다
      case ActionTypes.WIKI_PAGE_DELETE__SUCCESS:
      case ActionTypes.WIKI_PAGE_DELETE_HANDLE:
        WikiPageAttachment.filter({ wikiPageId: payload.wikiPage.id }).delete();

        break;
      default:
    }
  }
}
