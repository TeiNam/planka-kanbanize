/*!
 * Copyright (c) 2024 PLANKA Software GmbH
 * Licensed under the Fair Use License: https://github.com/plankanban/planka/blob/master/LICENSE.md
 */

const { idInput } = require('../../../utils/inputs');
const { getAccessibleAttachment } = require('../../../utils/wiki-access');

const Errors = {
  ATTACHMENT_NOT_FOUND: {
    attachmentNotFound: 'Attachment not found',
  },
};

const FILE_NAMES = ['outside-360', 'outside-720'];

module.exports = {
  inputs: {
    id: {
      ...idInput,
      required: true,
    },
    fileName: {
      type: 'string',
      isIn: FILE_NAMES,
      required: true,
    },
    fileExtension: {
      type: 'string',
      maxLength: 128,
      required: true,
    },
  },

  exits: {
    attachmentNotFound: {
      responseType: 'notFound',
    },
  },

  async fn(inputs, exits) {
    const { attachment } = await getAccessibleAttachment(inputs.id, this.req.currentUser);
    const { data } = attachment;

    // SVG 는 썸네일이 만들어졌더라도 인라인으로 내보내지 않는다
    if (!data.image || inputs.fileExtension !== data.image.thumbnailsExtension) {
      throw Errors.ATTACHMENT_NOT_FOUND;
    }

    const fileManager = sails.hooks['file-manager'].getInstance();

    let readStream;
    let headers;

    try {
      [readStream, headers] = await fileManager.read(
        `${sails.config.custom.attachmentsPathSegment}/${data.uploadedFileId}/thumbnails/${inputs.fileName}.${inputs.fileExtension}`,
        { withHeaders: true },
      );
    } catch (error) {
      throw Errors.ATTACHMENT_NOT_FOUND;
    }

    this.res.set({
      ...headers,
      'Content-Type': data.mimeType,
      'X-Content-Type-Options': 'nosniff',
      'Cache-Control': 'private, max-age=86400, no-transform',
    });

    readStream.on('error', () => {
      if (this.res.headersSent) {
        this.res.destroy();
      } else {
        throw Errors.ATTACHMENT_NOT_FOUND;
      }
    });

    return exits.success(readStream);
  },
};
