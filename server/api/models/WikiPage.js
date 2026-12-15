/*!
 * Copyright (c) 2024 PLANKA Software GmbH
 * Licensed under the Fair Use License: https://github.com/plankanban/planka/blob/master/LICENSE.md
 */

/**
 * WikiPage.js
 *
 * @description :: 프로젝트 위키 문서. parentId 로 트리를 이룬다. body 는 목록·소켓 응답에 싣지 않는다.
 */

const Types = {
  MARKDOWN: 'markdown',
  HTML: 'html',
};

const OthersPermissions = {
  EDIT: 'edit',
  READ: 'read',
};

module.exports = {
  Types,
  OthersPermissions,

  tableName: 'wiki_page',

  attributes: {
    //  ╔═╗╦═╗╦╔╦╗╦╔╦╗╦╦  ╦╔═╗╔═╗
    //  ╠═╝╠╦╝║║║║║ ║ ║╚╗╔╝║╣ ╚═╗
    //  ╩  ╩╚═╩╩ ╩╩ ╩ ╩ ╚╝ ╚═╝╚═╝

    type: {
      type: 'string',
      isIn: Object.values(Types),
      required: true,
    },
    title: {
      type: 'string',
      required: true,
    },
    body: {
      type: 'string',
      allowNull: true,
    },
    othersPermission: {
      type: 'string',
      isIn: Object.values(OthersPermissions),
      defaultsTo: OthersPermissions.EDIT,
      columnName: 'others_permission',
    },
    position: {
      type: 'number',
      required: true,
    },
    version: {
      type: 'number',
      defaultsTo: 1,
    },
    isArchived: {
      type: 'boolean',
      defaultsTo: false,
      columnName: 'is_archived',
    },
    archivedAt: {
      type: 'ref',
      columnName: 'archived_at',
    },

    //  ╔═╗╔╦╗╔╗ ╔═╗╔╦╗╔═╗
    //  ║╣ ║║║╠╩╗║╣  ║║╚═╗
    //  ╚═╝╩ ╩╚═╝╚═╝═╩╝╚═╝

    //  ╔═╗╔═╗╔═╗╔═╗╔═╗╦╔═╗╔╦╗╦╔═╗╔╗╔╔═╗
    //  ╠═╣╚═╗╚═╗║ ║║  ║╠═╣ ║ ║║ ║║║║╚═╗
    //  ╩ ╩╚═╝╚═╝╚═╝╚═╝╩╩ ╩ ╩ ╩╚═╝╝╚╝╚═╝

    projectId: {
      model: 'Project',
      required: true,
      columnName: 'project_id',
    },
    parentId: {
      model: 'WikiPage',
      columnName: 'parent_id',
    },
    creatorUserId: {
      model: 'User',
      columnName: 'creator_user_id',
    },
  },
};
