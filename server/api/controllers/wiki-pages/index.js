/*!
 * Copyright (c) 2024 PLANKA Software GmbH
 * Licensed under the Fair Use License: https://github.com/plankanban/planka/blob/master/LICENSE.md
 */

/**
 * @swagger
 * /projects/{projectId}/wiki-pages:
 *   get:
 *     summary: Get wiki pages of a project
 *     description: Retrieves the wiki page tree of a project without page bodies. Requires project membership.
 *     tags:
 *       - Wiki Pages
 *     operationId: getWikiPages
 *     parameters:
 *       - name: projectId
 *         in: path
 *         required: true
 *         description: ID of the project
 *         schema:
 *           type: string
 *           example: "1357158568008091264"
 *     responses:
 *       200:
 *         description: Wiki pages retrieved successfully
 *         content:
 *           application/json:
 *             schema:
 *               type: object
 *               required:
 *                 - items
 *               properties:
 *                 items:
 *                   type: array
 *                   items:
 *                     type: object
 *       401:
 *         $ref: '#/components/responses/Unauthorized'
 *       404:
 *         $ref: '#/components/responses/NotFound'
 */

const { idInput } = require('../../../utils/inputs');

const Errors = {
  PROJECT_NOT_FOUND: {
    projectNotFound: 'Project not found',
  },
};

module.exports = {
  inputs: {
    projectId: {
      ...idInput,
      required: true,
    },
  },

  exits: {
    projectNotFound: {
      responseType: 'notFound',
    },
  },

  async fn(inputs) {
    const { isMember } = await sails.helpers.wikiPages.getAccess.with({
      projectId: inputs.projectId,
      user: this.req.currentUser,
    });

    if (!isMember) {
      throw Errors.PROJECT_NOT_FOUND;
    }

    const pages = await WikiPage.qm.getByProjectId(inputs.projectId);

    return {
      items: pages.map((page) => sails.helpers.wikiPages.presentSummary(page)),
    };
  },
};
