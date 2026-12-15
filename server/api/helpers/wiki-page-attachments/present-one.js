/*!
 * Copyright (c) 2024 PLANKA Software GmbH
 * Licensed under the Fair Use License: https://github.com/plankanban/planka/blob/master/LICENSE.md
 */

// 카드 첨부(file)와 같은 URL 모양, 경로만 /wiki-page-attachments/...
module.exports = {
  sync: true,

  inputs: {
    record: {
      type: 'ref',
      required: true,
    },
  },

  fn({ record }) {
    const { filename, mimeType, size, image } = record.data;
    const baseUrl = `${sails.config.custom.baseUrl}/wiki-page-attachments/${record.id}/download`;

    return {
      ..._.pick(record, ['id', 'wikiPageId', 'name', 'creatorUserId', 'createdAt']),
      data: {
        filename,
        mimeType,
        size,
        image: image ? _.omit(image, 'thumbnailsExtension') : null,
        url: `${baseUrl}/${filename}`,
        thumbnailUrls: image && {
          outside360: `${baseUrl}/thumbnails/outside-360.${image.thumbnailsExtension}`,
          outside720: `${baseUrl}/thumbnails/outside-720.${image.thumbnailsExtension}`,
        },
      },
    };
  },
};
