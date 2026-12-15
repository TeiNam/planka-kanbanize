/*!
 * Copyright (c) 2024 PLANKA Software GmbH
 * Licensed under the Fair Use License: https://github.com/plankanban/planka/blob/master/LICENSE.md
 */

/**
 * WikiPageRevision.js
 *
 * @description :: 위키 문서의 수정 기록(내용이 바뀔 때마다 한 줄). 문서별 version 은 하나뿐이다.
 */

module.exports = {
  tableName: 'wiki_page_revision',

  attributes: {
    //  ╔═╗╦═╗╦╔╦╗╦╔╦╗╦╦  ╦╔═╗╔═╗
    //  ╠═╝╠╦╝║║║║║ ║ ║╚╗╔╝║╣ ╚═╗
    //  ╩  ╩╚═╩╩ ╩╩ ╩ ╩ ╚╝ ╚═╝╚═╝

    version: {
      type: 'number',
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

    //  ╔═╗╦═╗╦╔═╗╦═╗╔═╗╔╗╔╔═╗
    //  ║ ║╠╦╝║║ ╦╠╦╝╠═╣║║║╚═╗
    //  ╚═╝╩╚═╩╚═╝╩╚═╩ ╩╝╚╝╚═╝

    wikiPageId: {
      model: 'WikiPage',
      required: true,
      columnName: 'wiki_page_id',
    },
    userId: {
      model: 'User',
      columnName: 'user_id',
    },
  },
};
