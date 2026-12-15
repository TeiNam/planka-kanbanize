/*!
 * Copyright (c) 2024 PLANKA Software GmbH
 * Licensed under the Fair Use License: https://github.com/plankanban/planka/blob/master/LICENSE.md
 */

import { attr, fk } from 'redux-orm';

import BaseModel from './BaseModel';
import ActionTypes from '../constants/ActionTypes';

export default class extends BaseModel {
  static modelName = 'CardWikiPageLink';

  static fields = {
    id: attr(),
    creatorUserId: attr(),
    createdAt: attr(),
    cardId: fk({
      to: 'Card',
      as: 'card',
      relatedName: 'wikiPageLinks',
    }),
    wikiPageId: fk({
      to: 'WikiPage',
      as: 'wikiPage',
      relatedName: 'cardLinks',
    }),
  };

  static reducer({ type, payload }, CardWikiPageLink) {
    switch (type) {
      case ActionTypes.LOCATION_CHANGE_HANDLE:
      case ActionTypes.CORE_INITIALIZE:
      case ActionTypes.BOARD_FETCH__SUCCESS:
        if (payload.cardWikiPageLinks) {
          payload.cardWikiPageLinks.forEach((link) => {
            CardWikiPageLink.upsert(link);
          });
        }

        break;
      case ActionTypes.SOCKET_RECONNECT_HANDLE:
        CardWikiPageLink.all().delete();

        if (payload.cardWikiPageLinks) {
          payload.cardWikiPageLinks.forEach((link) => {
            CardWikiPageLink.upsert(link);
          });
        }

        break;
      case ActionTypes.CARD_WIKI_PAGE_LINK_CREATE__SUCCESS:
      case ActionTypes.CARD_WIKI_PAGE_LINK_CREATE_HANDLE:
        CardWikiPageLink.upsert(payload.cardWikiPageLink);

        break;
      case ActionTypes.CARD_WIKI_PAGE_LINK_DELETE__SUCCESS:
      case ActionTypes.CARD_WIKI_PAGE_LINK_DELETE_HANDLE: {
        const model = CardWikiPageLink.withId(payload.cardWikiPageLink.id);

        if (model) {
          model.delete();
        }

        break;
      }
      // 문서가 지워지면 그 문서로 가는 카드 연결도 사라진다
      case ActionTypes.WIKI_PAGE_DELETE__SUCCESS:
      case ActionTypes.WIKI_PAGE_DELETE_HANDLE:
        CardWikiPageLink.filter({ wikiPageId: payload.wikiPage.id }).delete();

        break;
      default:
    }
  }
}
