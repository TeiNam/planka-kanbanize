/*!
 * Copyright (c) 2024 PLANKA Software GmbH
 * Licensed under the Fair Use License: https://github.com/plankanban/planka/blob/master/LICENSE.md
 */

/**
 * 관리 화면에서 넣는 GitHub 동기화 토큰.
 * github_sync_token: SECRET_KEY 로 암호화한 값(utils/secret-box). 평문은 두지 않는다.
 * 환경변수 GITHUB_SYNC_TOKEN 이 있으면 그것이 이긴다.
 */

module.exports.up = (knex) =>
  knex.schema.alterTable('config', (table) => {
    table.text('github_sync_token');
  });

module.exports.down = (knex) =>
  knex.schema.alterTable('config', (table) => {
    table.dropColumn('github_sync_token');
  });
