/*!
 * Copyright (c) 2024 PLANKA Software GmbH
 * Licensed under the Fair Use License: https://github.com/plankanban/planka/blob/master/LICENSE.md
 */

/**
 * 프로젝트별 GitHub 동기화 토큰.
 * project_github_sync_token: SECRET_KEY 로 암호화한 토큰(어떤 응답에도 싣지 않는다). 프로젝트마다 하나, 프로젝트를 지우면 함께 지운다.
 * project.is_github_sync_token_set: 비밀이 아닌 "토큰 있음" 표시(프로젝트 전달 경로로 화면에 간다).
 * config.github_sync_token: 서버 전체 토큰을 없앤다(쓰던 곳이 없어 옮기지 않는다).
 */

module.exports.up = async (knex) => {
  await knex.schema.createTable('project_github_sync_token', (table) => {
    /* Columns */

    table.bigInteger('id').primary().defaultTo(knex.raw('next_id()'));

    table
      .bigInteger('project_id')
      .notNullable()
      .unique()
      .references('id')
      .inTable('project')
      .onDelete('CASCADE');
    table.text('token').notNullable();

    table.timestamp('created_at', true);
    table.timestamp('updated_at', true);
  });

  await knex.schema.alterTable('project', (table) => {
    table.boolean('is_github_sync_token_set').notNullable().defaultTo(false);
  });

  await knex.schema.alterTable('config', (table) => {
    table.dropColumn('github_sync_token');
  });
};

module.exports.down = async (knex) => {
  await knex.schema.alterTable('config', (table) => {
    table.text('github_sync_token');
  });

  await knex.schema.alterTable('project', (table) => {
    table.dropColumn('is_github_sync_token_set');
  });

  await knex.schema.dropTable('project_github_sync_token');
};
