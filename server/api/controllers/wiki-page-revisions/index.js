/*!
 * Copyright (c) 2024 PLANKA Software GmbH
 * Licensed under the Fair Use License: https://github.com/plankanban/planka/blob/master/LICENSE.md
 */

/**
 * @swagger
 * /wiki-pages/{id}/revisions:
 *   get:
 *     summary: Get wiki page revisions
 *     description: Retrieves the revision list of a wiki page, newest first, without bodies. Requires project membership.
 *     tags:
 *       - Wiki Page Revisions
 *     operationId: getWikiPageRevisions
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
 *         description: Revisions retrieved successfully
 *         content:
 *           application/json:
 *             schema:
 *               type: object
 *               required:
 *                 - items
 *                 - included
 *               properties:
 *                 items:
 *                   type: array
 *                   items:
 *                     type: object
 *                 included:
 *                   type: object
 *                   properties:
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

    const revisions = await WikiPageRevision.qm.getByWikiPageId(page.id);
    const users = await User.qm.getByIds(
      sails.helpers.utils.mapRecords(revisions, 'userId', true, true),
    );

    return {
      items: revisions.map((revision) => ({
        ..._.pick(revision, ['id', 'version', 'title', 'userId', 'createdAt']),
        type: page.type,
      })),
      included: {
        users: sails.helpers.users.presentMany(users, currentUser),
      },
    };
  },
};
