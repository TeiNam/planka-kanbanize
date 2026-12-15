/*!
 * Copyright (c) 2024 PLANKA Software GmbH
 * Licensed under the Fair Use License: https://github.com/plankanban/planka/blob/master/LICENSE.md
 */

/**
 * @swagger
 * /wiki-pages/{id}/attachments:
 *   post:
 *     summary: Create wiki page attachment
 *     description: Uploads a file attached to a wiki page. Requires edit rights on the page.
 *     tags:
 *       - Wiki Page Attachments
 *     operationId: createWikiPageAttachment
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
 *               - file
 *             properties:
 *               name:
 *                 type: string
 *                 maxLength: 128
 *                 description: Display name (defaults to the file name)
 *               file:
 *                 type: string
 *                 format: binary
 *     responses:
 *       200:
 *         description: Attachment created successfully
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
 *       422:
 *         description: No file was uploaded or upload error
 */

const { rimraf } = require('rimraf');
const { idInput } = require('../../../utils/inputs');
const { getAccessiblePage } = require('../../../utils/wiki-access');
const { canEditWikiPage } = require('../../../utils/wiki-permissions');
const { hasForbiddenFileNameChars } = require('../../../utils/wiki-tree');

const MAX_NAME_LENGTH = 128;

const Errors = {
  NOT_ENOUGH_RIGHTS: {
    notEnoughRights: 'Not enough rights',
  },
  NO_FILE_WAS_UPLOADED: {
    noFileWasUploaded: 'No file was uploaded',
  },
  INVALID_FILE_NAME: {
    invalidFileName: 'Invalid file name',
  },
};

module.exports = {
  inputs: {
    id: {
      ...idInput,
      required: true,
    },
    name: {
      type: 'string',
      isNotEmptyString: true,
      maxLength: MAX_NAME_LENGTH,
    },
  },

  exits: {
    wikiPageNotFound: {
      responseType: 'notFound',
    },
    notEnoughRights: {
      responseType: 'forbidden',
    },
    noFileWasUploaded: {
      responseType: 'unprocessableEntity',
    },
    invalidFileName: {
      responseType: 'unprocessableEntity',
    },
    uploadError: {
      responseType: 'unprocessableEntity',
    },
  },

  async fn(inputs, exits) {
    const { currentUser } = this.req;
    const { page, project, isManager } = await getAccessiblePage(inputs.id, currentUser);

    // 파일을 받기 전에 권한부터 본다
    if (!canEditWikiPage({ page, userId: currentUser.id, isManager })) {
      throw Errors.NOT_ENOUGH_RIGHTS;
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

    // 파일 이름이 내려받기 URL 에 들어가므로 URL 을 깨뜨리는 글자는 받지 않는다
    if (hasForbiddenFileNameChars(file.filename)) {
      await rimraf(file.fd);
      throw Errors.INVALID_FILE_NAME;
    }

    const data = await sails.helpers.attachments.processUploadedFile(file);

    const attachment = await sails.helpers.wikiPageAttachments.createOne.with({
      values: {
        wikiPageId: page.id,
        creatorUserId: currentUser.id,
        name: inputs.name || data.filename.slice(0, MAX_NAME_LENGTH),
        data,
      },
      project,
      request: this.req,
    });

    return exits.success({
      item: sails.helpers.wikiPageAttachments.presentOne(attachment),
    });
  },
};
