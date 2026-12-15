/*!
 * Copyright (c) 2024 PLANKA Software GmbH
 * Licensed under the Fair Use License: https://github.com/plankanban/planka/blob/master/LICENSE.md
 */

/**
 * 프로젝트의 위키 접근 판정. 프로젝트가 없으면 project null 과 둘 다 false.
 * isManager: 프로젝트 관리자(공유 프로젝트면 서버 admin 포함), isMember: 관리자 + 어느 보드든 멤버.
 */

module.exports = {
  inputs: {
    projectId: {
      type: 'string',
      required: true,
    },
    user: {
      type: 'ref',
      required: true,
    },
  },

  async fn(inputs) {
    const project = await Project.qm.getOneById(inputs.projectId);

    if (!project) {
      return { project: null, isMember: false, isManager: false };
    }

    const scoper = sails.helpers.projects.makeScoper.with({ record: project });

    const isManager = (await scoper.getUserIdsWithFullProjectVisibility()).includes(inputs.user.id);
    const isMember =
      isManager || (await scoper.getProjectRelatedUserIds()).includes(inputs.user.id);

    return { project, isMember, isManager };
  },
};
