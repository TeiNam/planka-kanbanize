/*!
 * Copyright (c) 2024 PLANKA Software GmbH
 * Licensed under the Fair Use License: https://github.com/plankanban/planka/blob/master/LICENSE.md
 */

/**
 * @swagger
 * /wiki-pages/{id}:
 *   get:
 *     summary: Get wiki page
 *     description: Retrieves a wiki page with its body. Requires project membership.
 *     tags:
 *       - Wiki Pages
 *     operationId: getWikiPage
 *     parameters:
 *       - name: id
 *         in: path
 *         required: true
 *         description: ID of the wiki page
 *         schema:
 *           type: string
 *           example: "1357158568008091264"
 *     responses:
 *       200:
 *         description: Wiki page retrieved successfully
 *         content:
 *           application/json:
 *             schema:
 *               type: object
 *               required:
 *                 - item
 *                 - included
 *               properties:
 *                 item:
 *                   type: object
 *                 included:
 *                   type: object
 *                   properties:
 *                     attachments:
 *                       type: array
 *                       items:
 *                         type: object
 *                     cardLinks:
 *                       type: array
 *                       items:
 *                         type: object
 *                     cards:
 *                       type: array
 *                       items:
 *                         type: object
 *                     users:
 *                       type: array
 *                       items:
 *                         $ref: '#/components/schemas/User'
 *       401:
 *         $ref: '#/components/responses/Unauthorized'
 *       404:
 *         $ref: '#/components/responses/NotFound'
 */

const { idInput } = require('../../../utils/inputs');
const { getAccessiblePage } = require('../../../utils/wiki-access');

module.exports = {
  inputs: {
    id: {
      ...idInput,
      required: true,
    },
  },

  exits: {
    wikiPageNotFound: {
      responseType: 'notFound',
    },
  },

  async fn(inputs) {
    const { currentUser } = this.req;
    const { page, isManager } = await getAccessiblePage(inputs.id, currentUser);

    // 작성자와 마지막 판 작성자
    const lastRevision = await WikiPageRevision.qm.getLatestByWikiPageId(page.id);
    const userIds = _.uniq(
      [page.creatorUserId, lastRevision && lastRevision.userId].filter(Boolean),
    );
    const attachments = await WikiPageAttachment.qm.getByWikiPageId(page.id);
    const users = await User.qm.getByIds(userIds);

    // 요청자가 볼 수 있는 보드의 카드와 그 연결만
    const links = await CardWikiPageLink.qm.getByWikiPageId(page.id);
    const allCards = await Card.qm.getByIds(_.uniq(links.map((link) => link.cardId)));
    const memberships = isManager
      ? []
      : await BoardMembership.qm.getByBoardIdsAndUserId(
          _.uniq(allCards.map((card) => card.boardId)),
          currentUser.id,
        );
    const visibleBoardIds = new Set(memberships.map((membership) => membership.boardId));
    const cards = allCards.filter((card) => isManager || visibleBoardIds.has(card.boardId));
    const visibleCardIds = new Set(cards.map((card) => card.id));

    return {
      item: sails.helpers.wikiPages.presentOne(page),
      included: {
        attachments: attachments.map((attachment) =>
          sails.helpers.wikiPageAttachments.presentOne(attachment),
        ),
        cardLinks: links
          .filter((link) => visibleCardIds.has(link.cardId))
          .map((link) => sails.helpers.cardWikiPageLinks.presentOne(link)),
        cards: cards.map((card) => _.pick(card, ['id', 'boardId', 'listId', 'name'])),
        users: sails.helpers.users.presentMany(users, currentUser),
      },
    };
  },
};
