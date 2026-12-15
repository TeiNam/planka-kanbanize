/*!
 * Copyright (c) 2024 PLANKA Software GmbH
 * Licensed under the Fair Use License: https://github.com/plankanban/planka/blob/master/LICENSE.md
 */

module.exports = {
  inputs: {
    record: {
      type: 'ref',
      required: true,
    },
    // 연결이 걸려 있던 보드 id(카드가 옮겨진 뒤에는 옛 보드)
    boardId: {
      type: 'string',
      required: true,
    },
    request: {
      type: 'ref',
    },
  },

  async fn(inputs) {
    const link = await CardWikiPageLink.qm.deleteOne(inputs.record.id);

    if (link) {
      sails.sockets.broadcast(
        `board:${inputs.boardId}`,
        'cardWikiPageLinkDelete',
        {
          item: sails.helpers.cardWikiPageLinks.presentOne(link),
        },
        inputs.request,
      );
    }

    return link;
  },
};
