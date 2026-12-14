/*!
 * Copyright (c) 2024 PLANKA Software GmbH
 * Licensed under the Fair Use License: https://github.com/plankanban/planka/blob/master/LICENSE.md
 */

/**
 * GitHub 동기화 상태 확인.
 * github_repository_id: 연결한 저장소의 GitHub id(같은 이름이 다른 저장소로 다시 쓰여도 알아보게)
 * github_public_confirmed: 카드 내용이 공개되는 데 동의했는지(비공개였다가 공개로 바뀌면 멈춘다)
 * github_sync_error: 주기 작업이 만난 문제(Board.GithubSyncErrors)
 */

module.exports.up = async (knex) => {
  await knex.schema.alterTable('board', (table) => {
    table.bigInteger('github_repository_id');
    table.boolean('github_public_confirmed').notNullable().defaultTo(false);
    table.text('github_sync_error');
  });

  // 이미 연결된 보드는 이전 규칙(공개 저장소는 동의를 받고 연결, 나중에 공개로 바뀌어도 계속 게시)을 유지한다
  await knex('board').whereNotNull('github_repository').update({ github_public_confirmed: true });
};

module.exports.down = async (knex) => {
  await knex.schema.alterTable('board', (table) => {
    table.dropColumn('github_repository_id');
    table.dropColumn('github_public_confirmed');
    table.dropColumn('github_sync_error');
  });
};
