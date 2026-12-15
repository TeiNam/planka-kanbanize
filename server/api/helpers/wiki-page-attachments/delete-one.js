/*!
 * Copyright (c) 2024 PLANKA Software GmbH
 * Licensed under the Fair Use License: https://github.com/plankanban/planka/blob/master/LICENSE.md
 */

// project 가 없으면(문서·프로젝트 삭제 중) 브로드캐스트하지 않고 파일 참조만 정리한다
module.exports = {
  inputs: {
    record: {
      type: 'ref',
      required: true,
    },
    project: {
      type: 'ref',
    },
    request: {
      type: 'ref',
    },
  },

  async fn(inputs) {
    const { wikiPageAttachment, uploadedFile } = await WikiPageAttachment.qm.deleteOne(
      inputs.record.id,
    );

    if (uploadedFile) {
      sails.helpers.utils.removeUnreferencedUploadedFiles(uploadedFile);
    }

    if (wikiPageAttachment && inputs.project) {
      await sails.helpers.wikiPages.broadcast.with({
        project: inputs.project,
        event: 'wikiPageAttachmentDelete',
        data: { item: sails.helpers.wikiPageAttachments.presentOne(wikiPageAttachment) },
        request: inputs.request,
      });
    }

    return wikiPageAttachment;
  },
};
