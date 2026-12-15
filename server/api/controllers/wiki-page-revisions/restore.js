/*!
 * Copyright (c) 2024 PLANKA Software GmbH
 * Licensed under the Fair Use License: https://github.com/plankanban/planka/blob/master/LICENSE.md
 */

/**
 * @swagger
 * /wiki-page-revisions/{id}/restore:
 *   post:
 *     summary: Restore wiki page revision
 *     description: Restores the title and body of a revision as a new revision (restoring is recorded in the history, even when the content equals the current one). Requires edit rights. A different current version than baseVersion returns 409.
 *     tags:
 *       - Wiki Page Revisions
 *     operationId: restoreWikiPageRevision
 *     parameters:
 *       - name: id
 *         in: path
 *         required: true
 *         description: ID of the revision
 *         schema:
 *           type: string
 *           example: "1357158568008091264"
 *     requestBody:
 *       required: true
 *       content:
 *         application/json:
 *           schema:
 *             type: object
 *             required:
 *               - baseVersion
 *             properties:
 *               baseVersion:
 *                 type: number
 *                 description: Version the restore is based on
 *     responses:
 *       200:
 *         description: Revision restored successfully
 *         content:
 *           application/json:
 *             schema:
 *               type: object
 *               required:
 *                 - item
 *               properties:
 *                 item:
 *                   type: object
 *       400:
 *         $ref: '#/components/responses/ValidationError'
 *       401:
 *         $ref: '#/components/responses/Unauthorized'
 *       403:
 *         $ref: '#/components/responses/Forbidden'
 *       404:
 *         $ref: '#/components/responses/NotFound'
 *       409:
 *         description: Wiki page changed since baseVersion
 */

const { idInput } = require('../../../utils/inputs');
const { getAccessiblePage } = require('../../../utils/wiki-access');
const { canEditWikiPage } = require('../../../utils/wiki-permissions');

const Errors = {
  REVISION_NOT_FOUND: {
    revisionNotFound: 'Revision not found',
  },
  NOT_ENOUGH_RIGHTS: {
    notEnoughRights: 'Not enough rights',
  },
  VERSION_CONFLICT: {
    versionConflict: 'Wiki page changed',
  },
};

module.exports = {
  inputs: {
    id: {
      ...idInput,
      required: true,
    },
    baseVersion: {
      type: 'number',
      min: 1,
      isInteger: true,
      required: true,
    },
  },

  exits: {
    revisionNotFound: {
      responseType: 'notFound',
    },
    wikiPageNotFound: {
      responseType: 'notFound',
    },
    notEnoughRights: {
      responseType: 'forbidden',
    },
    versionConflict: {
      responseType: 'conflict',
    },
  },

  async fn(inputs) {
    const { currentUser } = this.req;
    const revision = await WikiPageRevision.qm.getOneById(inputs.id);

    if (!revision) {
      throw Errors.REVISION_NOT_FOUND;
    }

    const { page, isManager } = await getAccessiblePage(revision.wikiPageId, currentUser);

    if (!canEditWikiPage({ page, userId: currentUser.id, isManager })) {
      throw Errors.NOT_ENOUGH_RIGHTS;
    }

    const updatedPage = await sails.helpers.wikiPages.updateOne
      .with({
        record: page,
        values: { title: revision.title, body: revision.body },
        baseVersion: inputs.baseVersion,
        shouldCreateRevision: true,
        actorUser: currentUser,
        request: this.req,
      })
      .intercept('versionConflict', () => Errors.VERSION_CONFLICT);

    return {
      item: sails.helpers.wikiPages.presentOne(updatedPage),
    };
  },
};
