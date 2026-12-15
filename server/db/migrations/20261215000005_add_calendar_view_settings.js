/*!
 * Copyright (c) 2024 PLANKA Software GmbH
 * Licensed under the Fair Use License: https://github.com/plankanban/planka/blob/master/LICENSE.md
 */

/**
 * 캘린더 주간 보기 설정.
 * project.calendar_start_hour / calendar_end_hour: 주간 보기에 보이는 시각 범위 [start, end), 0 ≤ start < end ≤ 24.
 * user_account.default_calendar_view: 캘린더를 열 때의 기본 보기(month | week).
 */

module.exports.up = async (knex) => {
  await knex.schema.alterTable('project', (table) => {
    table.integer('calendar_start_hour').notNullable().defaultTo(6);
    table.integer('calendar_end_hour').notNullable().defaultTo(23);
  });

  await knex.schema.alterTable('user_account', (table) => {
    table.text('default_calendar_view').notNullable().defaultTo('month');
  });
};

module.exports.down = async (knex) => {
  await knex.schema.alterTable('project', (table) => {
    table.dropColumn('calendar_start_hour');
    table.dropColumn('calendar_end_hour');
  });

  await knex.schema.alterTable('user_account', (table) => {
    table.dropColumn('default_calendar_view');
  });
};
