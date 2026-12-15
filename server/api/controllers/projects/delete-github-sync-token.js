/*!
 * Copyright (c) 2024 PLANKA Software GmbH
 * Licensed under the Fair Use License: https://github.com/plankanban/planka/blob/master/LICENSE.md
 */

/**
 * @swagger
 * /projects/{id}/github-sync-token:
 *   delete:
 *     summary: Remove the project's GitHub sync token
 *     description: Removes the project's GitHub sync token. Its boards stop syncing until a token is set again. Succeeds when no token is set. Requires project manager rights.
 *     tags:
 *       - Projects
 *     operationId: deleteProjectGithubSyncToken
 *     parameters:
 *       - name: id
 *         in: path
 *         required: true
 *         description: ID of the project
 *         schema:
 *           type: string
 *           example: "1357158568008091264"
 *     responses:
 *       200:
 *         description: Token removed
 *         content:
 *           application/json:
 *             schema:
 *               type: object
 *               required:
 *                 - item
 *               properties:
 *                 item:
 *                   $ref: '#/components/schemas/Project'
 *       400:
 *         $ref: '#/components/responses/ValidationError'
 *       401:
 *         $ref: '#/components/responses/Unauthorized'
 *       403:
 *         $ref: '#/components/responses/Forbidden'
 *       404:
 *         $ref: '#/components/responses/NotFound'
 */

const { idInput } = require('../../../utils/inputs');
const { getManagedProject } = require('../../../utils/project-github-sync-token');

module.exports = {
  inputs: {
    id: {
      ...idInput,
      required: true,
    },
  },

  exits: {
    projectNotFound: {
      responseType: 'notFound',
    },
    notEnoughRights: {
      responseType: 'forbidden',
    },
  },

  async fn(inputs) {
    const { currentUser } = this.req;

    const project = await getManagedProject(inputs.id, currentUser);

    const updatedProject = await sails.helpers.projects.updateGithubSyncToken.with({
      project,
      token: null,
      actorUser: currentUser,
      request: this.req,
    });

    return {
      item: updatedProject,
    };
  },
};
