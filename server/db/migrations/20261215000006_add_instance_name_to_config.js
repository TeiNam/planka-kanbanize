/*!
 * Copyright (c) 2024 PLANKA Software GmbH
 * Licensed under the Fair Use License: https://github.com/plankanban/planka/blob/master/LICENSE.md
 */

/**
 * config.instance_name: 좌측 상단 로고·로그인 화면·탭 제목에 보일 이름. null 이면 PLANKA.
 */

module.exports.up = (knex) =>
  knex.schema.alterTable('config', (table) => {
    table.text('instance_name');
  });

module.exports.down = (knex) =>
  knex.schema.alterTable('config', (table) => {
    table.dropColumn('instance_name');
  });
