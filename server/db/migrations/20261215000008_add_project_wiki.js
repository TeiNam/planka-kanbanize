/*!
 * Copyright (c) 2024 PLANKA Software GmbH
 * Licensed under the Fair Use License: https://github.com/plankanban/planka/blob/master/LICENSE.md
 */

/**
 * 프로젝트 위키.
 * wiki_page: 문서(트리). 프로젝트·상위 문서를 지우면 함께 지운다.
 * wiki_page_revision: 내용이 바뀔 때마다 한 줄(문서별 version 은 하나).
 * wiki_page_attachment: 문서 첨부(data 는 카드 첨부와 같은 모양).
 * card_wiki_page_link: 카드와 문서의 연결(쌍은 하나).
 */

module.exports.up = async (knex) => {
  await knex.schema.createTable('wiki_page', (table) => {
    /* Columns */

    table.bigInteger('id').primary().defaultTo(knex.raw('next_id()'));

    table
      .bigInteger('project_id')
      .notNullable()
      .references('id')
      .inTable('project')
      .onDelete('CASCADE');
    table.bigInteger('parent_id').references('id').inTable('wiki_page').onDelete('CASCADE');
    table
      .bigInteger('creator_user_id')
      .references('id')
      .inTable('user_account')
      .onDelete('SET NULL');

    table.text('type').notNullable();
    table.text('title').notNullable();
    table.text('body').notNullable().defaultTo('');
    table.text('others_permission').notNullable().defaultTo('edit');
    table.specificType('position', 'double precision').notNullable();
    table.integer('version').notNullable().defaultTo(1);
    table.boolean('is_archived').notNullable().defaultTo(false);
    table.timestamp('archived_at', true);

    table.timestamp('created_at', true);
    table.timestamp('updated_at', true);

    /* Indexes */

    table.index(['project_id', 'parent_id', 'position']);
  });

  await knex.schema.createTable('wiki_page_revision', (table) => {
    /* Columns */

    table.bigInteger('id').primary().defaultTo(knex.raw('next_id()'));

    table
      .bigInteger('wiki_page_id')
      .notNullable()
      .references('id')
      .inTable('wiki_page')
      .onDelete('CASCADE');
    table.bigInteger('user_id').references('id').inTable('user_account').onDelete('SET NULL');

    table.integer('version').notNullable();
    table.text('title').notNullable();
    table.text('body').notNullable().defaultTo('');

    table.timestamp('created_at', true);
    // 모델 공통 속성(updatedAt)이 있어 열을 둔다. 판은 고치지 않아 늘 null
    table.timestamp('updated_at', true);

    /* Indexes */

    table.unique(['wiki_page_id', 'version']);
  });

  await knex.schema.createTable('wiki_page_attachment', (table) => {
    /* Columns */

    table.bigInteger('id').primary().defaultTo(knex.raw('next_id()'));

    table
      .bigInteger('wiki_page_id')
      .notNullable()
      .references('id')
      .inTable('wiki_page')
      .onDelete('CASCADE');
    table
      .bigInteger('creator_user_id')
      .references('id')
      .inTable('user_account')
      .onDelete('SET NULL');

    table.text('name').notNullable();
    table.jsonb('data').notNullable();

    table.timestamp('created_at', true);
    table.timestamp('updated_at', true);

    /* Indexes */

    table.index('wiki_page_id');
  });

  await knex.schema.createTable('card_wiki_page_link', (table) => {
    /* Columns */

    table.bigInteger('id').primary().defaultTo(knex.raw('next_id()'));

    table.bigInteger('card_id').notNullable().references('id').inTable('card').onDelete('CASCADE');
    table
      .bigInteger('wiki_page_id')
      .notNullable()
      .references('id')
      .inTable('wiki_page')
      .onDelete('CASCADE');
    table
      .bigInteger('creator_user_id')
      .references('id')
      .inTable('user_account')
      .onDelete('SET NULL');

    table.timestamp('created_at', true);
    table.timestamp('updated_at', true);

    /* Indexes */

    table.unique(['card_id', 'wiki_page_id']);
    table.index('wiki_page_id');
  });
};

module.exports.down = async (knex) => {
  await knex.schema.dropTable('card_wiki_page_link');
  await knex.schema.dropTable('wiki_page_attachment');
  await knex.schema.dropTable('wiki_page_revision');
  await knex.schema.dropTable('wiki_page');
};
