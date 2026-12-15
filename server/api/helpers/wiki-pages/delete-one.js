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

    const attachments = await WikiPageAttachment.qm.getByWikiPageId(record.id);

    // 문서 행을 잠근 뒤 하위를 센다. 그사이 하위를 만들거나 옮겨 오는 요청은 FK 검사로 이 잠금을
    // 기다리므로, 확인과 삭제 사이에 생긴 하위 문서가 cascade 로 지워지지 않는다
    const result = await sails.getDatastore().transaction(async (db) => {
      await WikiPage.qm.lockOneById(record.id, db);

      if ((await WikiPage.qm.getChildrenCount(record.id, db)) > 0) {
        return null;
      }

      // 첨부는 UploadedFile 참조를 같은 트랜잭션에서 줄인다. 연결·판은 cascade
      const uploadedFiles = await attachments.reduce(
        async (previous, attachment) => [
          ...(await previous),
          (await WikiPageAttachment.qm.deleteOne(attachment.id, db)).uploadedFile,
        ],
        Promise.resolve([]),
      );

      return {
        page: await WikiPage.qm.deleteOne(record.id, db),
        uploadedFiles,
      };
    });

    if (!result) {
      throw 'hasChildren';
    }

    const { page, uploadedFiles } = result;

    sails.helpers.utils.removeUnreferencedUploadedFiles(uploadedFiles.filter(Boolean));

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
