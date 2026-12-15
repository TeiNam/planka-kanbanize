/*!
 * Copyright (c) 2024 PLANKA Software GmbH
 * Licensed under the Fair Use License: https://github.com/plankanban/planka/blob/master/LICENSE.md
 */

module.exports = {
  inputs: {
    record: {
      type: 'ref',
      required: true,
    },
    values: {
      type: 'ref',
      required: true,
    },
    project: {
      type: 'ref',
      required: true,
    },
    request: {
      type: 'ref',
    },
  },

  async fn(inputs) {
    const attachment = await WikiPageAttachment.qm.updateOne(inputs.record.id, inputs.values);

    if (attachment) {
      await sails.helpers.wikiPages.broadcast.with({
        project: inputs.project,
        event: 'wikiPageAttachmentUpdate',
        data: { item: sails.helpers.wikiPageAttachments.presentOne(attachment) },
        request: inputs.request,
      });
    }

    return attachment;
  },
};
