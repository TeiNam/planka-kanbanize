/*!
 * Copyright (c) 2024 PLANKA Software GmbH
 * Licensed under the Fair Use License: https://github.com/plankanban/planka/blob/master/LICENSE.md
 */

/**
 * @swagger
 * /wiki-page-revisions/{id}:
 *   get:
 *     summary: Get wiki page revision
 *     description: Retrieves a single revision of a wiki page with its body. Requires project membership.
 *     tags:
 *       - Wiki Page Revisions
 *     operationId: getWikiPageRevision
 *     parameters:
 *       - name: id
 *         in: path
 *         required: true
 *         description: ID of the revision
 *         schema:
 *           type: string
 *           example: "1357158568008091264"
 *     responses:
 *       200:
 *         description: Revision retrieved successfully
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
 *       404:
 *         $ref: '#/components/responses/NotFound'
 */

const { idInput } = require('../../../utils/inputs');
const { getAccessiblePage } = require('../../../utils/wiki-access');

const Errors = {
  REVISION_NOT_FOUND: {
    revisionNotFound: 'Revision not found',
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
    revisionNotFound: {
      responseType: 'notFound',
    },
    wikiPageNotFound: {
      responseType: 'notFound',
    },
  },

  async fn(inputs) {
    const revision = await WikiPageRevision.qm.getOneById(inputs.id);

    if (!revision) {
      throw Errors.REVISION_NOT_FOUND;
    }

    const { page } = await getAccessiblePage(revision.wikiPageId, this.req.currentUser);

    // 판에는 종류가 없다(문서 종류는 바뀌지 않음) -> 문서의 종류를 싣는다
    return {
      item: {
        ..._.pick(revision, [
          'id',
          'version',
          'title',
          'body',
          'userId',
          'createdAt',
          'wikiPageId',
        ]),
        type: page.type,
      },
    };
  },
};
