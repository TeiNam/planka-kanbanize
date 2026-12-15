/*!
 * Copyright (c) 2024 PLANKA Software GmbH
 * Licensed under the Fair Use License: https://github.com/plankanban/planka/blob/master/LICENSE.md
 */

/**
 * @swagger
 * /projects/{projectId}/wiki-pages:
 *   post:
 *     summary: Create wiki page
 *     description: Creates a Markdown wiki page at the end of its siblings. Requires project membership.
 *     tags:
 *       - Wiki Pages
 *     operationId: createWikiPage
 *     parameters:
 *       - name: projectId
 *         in: path
 *         required: true
 *         description: ID of the project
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
 *               - title
 *             properties:
 *               title:
 *                 type: string
 *                 maxLength: 256
 *                 description: Title of the page
 *               body:
 *                 type: string
 *                 description: Markdown body (up to 900000 UTF-8 bytes)
 *               parentId:
 *                 type: string
 *                 nullable: true
 *                 description: ID of the parent wiki page in the same project
 *     responses:
 *       200:
 *         description: Wiki page created successfully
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
 *       404:
 *         $ref: '#/components/responses/NotFound'
 *       422:
 *         description: Invalid parent or body too large
 */

const { idInput } = require('../../../utils/inputs');
const { MAX_TITLE_LENGTH, isBodyTooLarge } = require('../../../utils/wiki-tree');

const Errors = {
  PROJECT_NOT_FOUND: {
    projectNotFound: 'Project not found',
  },
  INVALID_TITLE: {
    invalidTitle: 'Invalid title',
  },
  BODY_TOO_LARGE: {
    bodyTooLarge: 'Body too large',
  },
  INVALID_PARENT: {
    invalidParent: 'Invalid parent',
  },
};

module.exports = {
  inputs: {
    projectId: {
      ...idInput,
      required: true,
    },
    title: {
      type: 'string',
      maxLength: MAX_TITLE_LENGTH,
      required: true,
    },
    body: {
      type: 'string',
    },
    parentId: {
      ...idInput,
      allowNull: true,
    },
  },

  exits: {
    projectNotFound: {
      responseType: 'notFound',
    },
    invalidTitle: {
      responseType: 'badRequest',
    },
    bodyTooLarge: {
      responseType: 'unprocessableEntity',
    },
    invalidParent: {
      responseType: 'unprocessableEntity',
    },
  },

  async fn(inputs) {
    const { currentUser } = this.req;

    const { isMember } = await sails.helpers.wikiPages.getAccess.with({
      projectId: inputs.projectId,
      user: currentUser,
    });

    if (!isMember) {
      throw Errors.PROJECT_NOT_FOUND;
    }

    const title = inputs.title.trim();

    if (!title) {
      throw Errors.INVALID_TITLE;
    }

    if (inputs.body !== undefined && isBodyTooLarge(inputs.body)) {
      throw Errors.BODY_TOO_LARGE;
    }

    const page = await sails.helpers.wikiPages.createOne
      .with({
        values: {
          projectId: inputs.projectId,
          parentId: inputs.parentId,
          type: WikiPage.Types.MARKDOWN,
          title,
          body: inputs.body,
        },
        actorUser: currentUser,
        request: this.req,
      })
      .intercept('invalidParent', () => Errors.INVALID_PARENT);

    return {
      item: sails.helpers.wikiPages.presentOne(page),
    };
  },
};
