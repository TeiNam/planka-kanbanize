/*!
 * Copyright (c) 2024 PLANKA Software GmbH
 * Licensed under the Fair Use License: https://github.com/plankanban/planka/blob/master/LICENSE.md
 */

/**
 * WikiPageChunk.js
 *
 * @description :: 위키 의미 검색 조각(절 하나와 그 토큰 벡터들). vchord 가 있을 때만 표가 있다.
 *                 embeddings(vector(128)[]) 는 Waterline 이 다루지 못해 query-methods 가 SQL 로 읽고 쓴다.
 */

module.exports = {
  tableName: 'wiki_page_chunk',

  attributes: {
    //  ╔═╗╦═╗╦╔╦╗╦╔╦╗╦╦  ╦╔═╗╔═╗
    //  ╠═╝╠╦╝║║║║║ ║ ║╚╗╔╝║╣ ╚═╗
    //  ╩  ╩╚═╩╩ ╩╩ ╩ ╩ ╚╝ ╚═╝╚═╝

    pageVersion: {
      type: 'number',
      required: true,
      columnName: 'page_version',
    },
    chunkIndex: {
      type: 'number',
      required: true,
      columnName: 'chunk_index',
    },
    heading: {
      type: 'string',
      allowNull: true,
    },
    content: {
      type: 'string',
      required: true,
    },
    contentHash: {
      type: 'string',
      required: true,
      columnName: 'content_hash',
    },
    model: {
      type: 'string',
      required: true,
    },
    embeddings: {
      type: 'ref',
    },

    //  ╔═╗╔═╗╔═╗╔═╗╔═╗╦╔═╗╔╦╗╦╔═╗╔╗╔╔═╗
    //  ╠═╣╚═╗╚═╗║ ║║  ║╠═╣ ║ ║║ ║║║║╚═╗
    //  ╩ ╩╚═╝╚═╝╚═╝╚═╝╩╩ ╩ ╩ ╩╚═╝╝╚╝╚═╝

    wikiPageId: {
      model: 'WikiPage',
      required: true,
      columnName: 'wiki_page_id',
    },
    projectId: {
      model: 'Project',
      required: true,
      columnName: 'project_id',
    },
  },
};
