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
    actorUser: {
      type: 'ref',
      required: true,
    },
    request: {
      type: 'ref',
    },
  },

  exits: {
    hasChildren: {},
  },

  async fn(inputs) {
    const { record } = inputs;

    if ((await WikiPage.qm.getChildrenCount(record.id)) > 0) {
      throw 'hasChildren';
    }

    // 첨부는 파일 참조를 먼저 정리한다. 연결·판은 cascade
    const attachments = await WikiPageAttachment.qm.getByWikiPageId(record.id);

    await Promise.all(
      attachments.map((attachment) =>
        sails.helpers.wikiPageAttachments.deleteOne.with({ record: attachment }),
      ),
    );

    const page = await WikiPage.qm.deleteOne(record.id);

    if (page) {
      const project = await Project.qm.getOneById(page.projectId);

      await sails.helpers.wikiPages.broadcast.with({
        project,
        event: 'wikiPageDelete',
        data: { item: sails.helpers.wikiPages.presentSummary(page) },
        request: inputs.request,
      });
    }

    return page;
  },
};
