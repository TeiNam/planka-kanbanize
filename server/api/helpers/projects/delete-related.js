/*!
 * Copyright (c) 2024 PLANKA Software GmbH
 * Licensed under the Fair Use License: https://github.com/plankanban/planka/blob/master/LICENSE.md
 */

module.exports = {
  inputs: {
    recordOrRecords: {
      type: 'ref',
      required: true,
    },
  },

  async fn(inputs) {
    let projectIdOrIds;
    if (_.isPlainObject(inputs.recordOrRecords)) {
      ({
        recordOrRecords: { id: projectIdOrIds },
      } = inputs);
    } else if (_.every(inputs.recordOrRecords, _.isPlainObject)) {
      projectIdOrIds = sails.helpers.utils.mapRecords(inputs.recordOrRecords);
    }

    await ProjectFavorite.qm.delete({
      projectId: projectIdOrIds,
    });

    const projectManagers = await ProjectManager.qm.delete({
      projectId: projectIdOrIds,
    });

    const { uploadedFiles } = await BackgroundImage.qm.delete({
      projectId: projectIdOrIds,
    });

    sails.helpers.utils.removeUnreferencedUploadedFiles(uploadedFiles);

    // 위키 첨부의 파일 참조를 먼저 정리한다(문서 행은 프로젝트 삭제로 cascade)
    const wikiPages = await WikiPage.qm.getByProjectId(projectIdOrIds);
    const wikiPageAttachments = await WikiPageAttachment.qm.getByWikiPageIds(
      sails.helpers.utils.mapRecords(wikiPages),
    );

    await Promise.all(
      wikiPageAttachments.map((record) =>
        sails.helpers.wikiPageAttachments.deleteOne.with({ record }),
      ),
    );

    const baseCustomFieldGroups = await BaseCustomFieldGroup.qm.delete({
      projectId: projectIdOrIds,
    });

    await sails.helpers.baseCustomFieldGroups.deleteRelated(baseCustomFieldGroups);

    const boards = await Board.qm.delete({
      projectId: projectIdOrIds,
    });

    await sails.helpers.boards.deleteRelated(boards);

    return { projectManagers };
  },
};
