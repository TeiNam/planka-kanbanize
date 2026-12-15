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

const INLINE_MIME_TYPES_SET = new Set([
  'application/pdf',
  'audio/mpeg',
  'audio/wav',
  'audio/ogg',
  'audio/opus',
  'audio/mp4',
  'audio/x-aac',
  'video/mp4',
  'video/ogg',
  'video/webm',
]);

// 스크립트가 실행될 수 있는 형식은 이미지·인라인 허용 여부와 상관없이 늘 내려받기로 준다
const ACTIVE_CONTENT_REGEX = /^(text\/html|application\/xhtml\+xml|image\/svg\+xml)$/i;
const ACTIVE_FILENAME_REGEX = /\.(html?|xhtml|svg)$/i;

module.exports = {
  inputs: {
    id: {
      ...idInput,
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

    const fileManager = sails.hooks['file-manager'].getInstance();

    let readStream;
    let headers;

    try {
      [readStream, headers] = await fileManager.read(
        `${sails.config.custom.attachmentsPathSegment}/${data.uploadedFileId}/${data.filename}`,
        { withHeaders: true },
      );
    } catch (error) {
      throw Errors.ATTACHMENT_NOT_FOUND;
    }

    if (data.mimeType) {
      headers['Content-Type'] = data.mimeType;
    }

    const isActive =
      ACTIVE_CONTENT_REGEX.test(headers['Content-Type'] || '') ||
      ACTIVE_CONTENT_REGEX.test(data.mimeType || '') ||
      ACTIVE_FILENAME_REGEX.test(data.filename);

    if (isActive || (!INLINE_MIME_TYPES_SET.has(data.mimeType) && !data.image)) {
      headers['Content-Disposition'] = 'attachment';
    }

    this.res.set({
      ...headers,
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
