/*!
 * Copyright (c) 2024 PLANKA Software GmbH
 * Licensed under the Fair Use License: https://github.com/plankanban/planka/blob/master/LICENSE.md
 */

/**
 * 위키 의미 검색 조각(wiki_page_chunk). vchord 확장이 없는 PostgreSQL 에서는 건너뛴다(의미 검색만 꺼진다).
 */

const { ensureSchema, dropSchema } = require('../wiki-search-schema');

module.exports.up = async (knex) => {
  if (!(await ensureSchema(knex))) {
    // eslint-disable-next-line no-console
    console.warn('vchord extension is not available, wiki semantic search is disabled');
  }
};

module.exports.down = (knex) => dropSchema(knex);
