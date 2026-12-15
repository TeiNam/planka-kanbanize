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
    const { page } = await getAccessiblePage(inputs.id, currentUser);

    // 작성자와 마지막 판 작성자
    const lastRevision = await WikiPageRevision.qm.getLatestByWikiPageId(page.id);
    const userIds = _.uniq(
      [page.creatorUserId, lastRevision && lastRevision.userId].filter(Boolean),
    );
    const attachments = await WikiPageAttachment.qm.getByWikiPageId(page.id);
    const users = await User.qm.getByIds(userIds);

    return {
      item: sails.helpers.wikiPages.presentOne(page),
      included: {
        attachments: attachments.map((attachment) =>
          sails.helpers.wikiPageAttachments.presentOne(attachment),
        ),
        cardLinks: [], // Task 4
        cards: [], // Task 4
        users: sails.helpers.users.presentMany(users, currentUser),
      },
    };
  },
};
