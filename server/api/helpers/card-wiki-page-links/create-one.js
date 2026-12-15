/*!
 * Copyright (c) 2024 PLANKA Software GmbH
 * Licensed under the Fair Use License: https://github.com/plankanban/planka/blob/master/LICENSE.md
 */

module.exports = {
  inputs: {
    card: {
      type: 'ref',
      required: true,
    },
    wikiPage: {
      type: 'ref',
      required: true,
    },
    actorUser: {
      type: 'ref',
      required: true,
    },
    request: {
      type: 'ref',
    },
  },

  exits: {
    alreadyLinked: {},
  },

  async fn(inputs) {
    let link;

    try {
      link = await CardWikiPageLink.qm.createOne({
        cardId: inputs.card.id,
        wikiPageId: inputs.wikiPage.id,
        creatorUserId: inputs.actorUser.id,
      });
    } catch (error) {
      if (error.code === 'E_UNIQUE') {
        throw 'alreadyLinked';
      }

      throw error;
    }

    sails.sockets.broadcast(
      `board:${inputs.card.boardId}`,
      'cardWikiPageLinkCreate',
      {
        item: sails.helpers.cardWikiPageLinks.presentOne(link),
        included: {
          wikiPages: [sails.helpers.wikiPages.presentSummary(inputs.wikiPage)],
        },
      },
      inputs.request,
    );

    return link;
  },
};
