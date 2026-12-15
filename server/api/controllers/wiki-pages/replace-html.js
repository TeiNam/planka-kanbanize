/*!
 * Copyright (c) 2024 PLANKA Software GmbH
 * Licensed under the Fair Use License: https://github.com/plankanban/planka/blob/master/LICENSE.md
 */

/**
 * @swagger
 * /wiki-pages/{id}/html:
 *   post:
 *     summary: Replace HTML of wiki page
 *     description: Replaces the body of an HTML wiki page with an uploaded .html/.htm file and creates a new revision. baseVersion is required; a different current version returns 409. Requires edit rights.
 *     tags:
 *       - Wiki Pages
 *     operationId: replaceWikiPageHtml
 *     parameters:
 *       - name: id
 *         in: path
 *         required: true
 *         description: ID of the wiki page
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
 *               - baseVersion
 *               - file
 *             properties:
 *               baseVersion:
 *                 type: number
 *               file:
 *                 type: string
 *                 format: binary
 *     responses:
 *       200:
 *         description: HTML replaced successfully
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
 *       422:
 *         description: No file, not an HTML page, invalid HTML file, or body too large
 */

const { idInput } = require('../../../utils/inputs');
const { getAccessiblePage } = require('../../../utils/wiki-access');
const { canEditWikiPage } = require('../../../utils/wiki-permissions');

const Errors = {
  NOT_ENOUGH_RIGHTS: {
    notEnoughRights: 'Not enough rights',
  },
  NOT_AN_HTML_PAGE: {
    notAnHtmlPage: 'Not an HTML page',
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
    wikiPageNotFound: {
      responseType: 'notFound',
    },
    notEnoughRights: {
      responseType: 'forbidden',
    },
    notAnHtmlPage: {
      responseType: 'unprocessableEntity',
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
    versionConflict: {
      responseType: 'conflict',
    },
  },

  async fn(inputs, exits) {
    const { currentUser } = this.req;
    const { page, isManager } = await getAccessiblePage(inputs.id, currentUser);

    if (!canEditWikiPage({ page, userId: currentUser.id, isManager })) {
      throw Errors.NOT_ENOUGH_RIGHTS;
    }

    if (page.type !== WikiPage.Types.HTML) {
      throw Errors.NOT_AN_HTML_PAGE;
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

    const body = await sails.helpers.wikiPages.readHtmlUpload
      .with({ file: _.last(files) })
      .intercept('invalidHtmlFile', () => Errors.INVALID_HTML_FILE)
      .intercept('invalidFileName', () => Errors.INVALID_FILE_NAME)
      .intercept('bodyTooLarge', () => Errors.BODY_TOO_LARGE);

    const updatedPage = await sails.helpers.wikiPages.updateOne
      .with({
        record: page,
        values: { body },
        baseVersion: inputs.baseVersion,
        actorUser: currentUser,
        request: this.req,
      })
      .intercept('versionConflict', () => Errors.VERSION_CONFLICT);

    return exits.success({
      item: sails.helpers.wikiPages.presentOne(updatedPage),
    });
  },
};
