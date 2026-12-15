/*!
 * Copyright (c) 2024 PLANKA Software GmbH
 * Licensed under the Fair Use License: https://github.com/plankanban/planka/blob/master/LICENSE.md
 */

/**
 * @swagger
 * /wiki-pages/{id}:
 *   delete:
 *     summary: Delete wiki page
 *     description: Permanently deletes a wiki page with its revisions, attachments and card links. Requires the author or a project manager. Pages with children cannot be deleted.
 *     tags:
 *       - Wiki Pages
 *     operationId: deleteWikiPage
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
 *         description: Wiki page deleted successfully
 *         content:
 *           application/json:
 *             schema:
 *               type: object
 *               required:
 *                 - item
 *               properties:
 *                 item:
 *                   type: object
 *       401:
 *         $ref: '#/components/responses/Unauthorized'
 *       403:
 *         $ref: '#/components/responses/Forbidden'
 *       404:
 *         $ref: '#/components/responses/NotFound'
 *       409:
 *         description: Wiki page has children
 */

const { idInput } = require('../../../utils/inputs');
const { getAccessiblePage } = require('../../../utils/wiki-access');
const { canDeleteWikiPage } = require('../../../utils/wiki-permissions');

const Errors = {
  NOT_ENOUGH_RIGHTS: {
    notEnoughRights: 'Not enough rights',
  },
  HAS_CHILDREN: {
    hasChildren: 'Wiki page has children',
  },
};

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
    notEnoughRights: {
      responseType: 'forbidden',
    },
    hasChildren: {
      responseType: 'conflict',
    },
  },

  async fn(inputs) {
    const { currentUser } = this.req;
    const { page, isManager } = await getAccessiblePage(inputs.id, currentUser);

    if (!canDeleteWikiPage({ page, userId: currentUser.id, isManager })) {
      throw Errors.NOT_ENOUGH_RIGHTS;
    }

    const deletedPage = await sails.helpers.wikiPages.deleteOne
      .with({
        record: page,
        actorUser: currentUser,
        request: this.req,
      })
      .intercept('hasChildren', () => Errors.HAS_CHILDREN);

    return {
      item: sails.helpers.wikiPages.presentSummary(deletedPage || page),
    };
  },
};
