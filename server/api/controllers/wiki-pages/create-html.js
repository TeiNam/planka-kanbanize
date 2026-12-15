/*!
 * Copyright (c) 2024 PLANKA Software GmbH
 * Licensed under the Fair Use License: https://github.com/plankanban/planka/blob/master/LICENSE.md
 */

/**
 * @swagger
 * /projects/{projectId}/wiki-pages/html:
 *   post:
 *     summary: Create HTML wiki page
 *     description: Creates an HTML wiki page from an uploaded .html/.htm file (UTF-8, up to 5 MiB). The title defaults to the file name without extension. Requires project membership.
 *     tags:
 *       - Wiki Pages
 *     operationId: createHtmlWikiPage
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
 *         multipart/form-data:
 *           schema:
 *             type: object
 *             required:
 *               - file
 *             properties:
 *               title:
 *                 type: string
 *                 maxLength: 256
 *               parentId:
 *                 type: string
 *               file:
 *                 type: string
 *                 format: binary
 *     responses:
 *       200:
 *         description: HTML wiki page created successfully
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
 *         description: No file, invalid HTML file, body too large, or invalid parent
 */

const path = require('path');

const { idInput } = require('../../../utils/inputs');
const { MAX_TITLE_LENGTH } = require('../../../utils/wiki-tree');

const Errors = {
  PROJECT_NOT_FOUND: {
    projectNotFound: 'Project not found',
  },
  INVALID_TITLE: {
    invalidTitle: 'Invalid title',
  },
  NO_FILE_WAS_UPLOADED: {
    noFileWasUploaded: 'No file was uploaded',
  },
  INVALID_HTML_FILE: {
    invalidHtmlFile: 'Invalid HTML file',
  },
  INVALID_FILE_NAME: {
    invalidFileName: 'Invalid file name',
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
    noFileWasUploaded: {
      responseType: 'unprocessableEntity',
    },
    uploadError: {
      responseType: 'unprocessableEntity',
    },
    invalidHtmlFile: {
      responseType: 'unprocessableEntity',
    },
    invalidFileName: {
      responseType: 'unprocessableEntity',
    },
    bodyTooLarge: {
      responseType: 'unprocessableEntity',
    },
    invalidParent: {
      responseType: 'unprocessableEntity',
    },
  },

  async fn(inputs, exits) {
    const { currentUser } = this.req;

    const { isMember } = await sails.helpers.wikiPages.getAccess.with({
      projectId: inputs.projectId,
      user: currentUser,
    });

    if (!isMember) {
      throw Errors.PROJECT_NOT_FOUND;
    }

    let files;
    try {
      files = await sails.helpers.utils.receiveFile(this.req.file('file'));
    } catch (error) {
      return exits.uploadError(error.message);
    }

    if (files.length === 0) {
      throw Errors.NO_FILE_WAS_UPLOADED;
    }

    const file = _.last(files);
    const defaultTitle = path.parse(file.filename || '').name.slice(0, MAX_TITLE_LENGTH);

    const body = await sails.helpers.wikiPages.readHtmlUpload
      .with({ file })
      .intercept('invalidHtmlFile', () => Errors.INVALID_HTML_FILE)
      .intercept('invalidFileName', () => Errors.INVALID_FILE_NAME)
      .intercept('bodyTooLarge', () => Errors.BODY_TOO_LARGE);

    const title = (inputs.title === undefined ? defaultTitle : inputs.title).trim();

    if (!title) {
      throw Errors.INVALID_TITLE;
    }

    const page = await sails.helpers.wikiPages.createOne
      .with({
        values: {
          projectId: inputs.projectId,
          parentId: inputs.parentId,
          type: WikiPage.Types.HTML,
          title,
          body,
        },
        actorUser: currentUser,
        request: this.req,
      })
      .intercept('invalidParent', () => Errors.INVALID_PARENT);

    return exits.success({
      item: sails.helpers.wikiPages.presentOne(page),
    });
  },
};
