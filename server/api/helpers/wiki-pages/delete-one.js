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

    // 첨부 파일 정리는 Task 3 에서 wikiPageAttachments.deleteOne 으로 이어 붙인다. 연결·판은 cascade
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
