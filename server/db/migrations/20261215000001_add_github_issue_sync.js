/*!
 * Copyright (c) 2024 PLANKA Software GmbH
 * Licensed under the Fair Use License: https://github.com/plankanban/planka/blob/master/LICENSE.md
 */

/**
 * 보드 ↔ GitHub 저장소 이슈 동기화.
 * board: 연결 저장소(owner/repo), 연결 시각, 연결한 사용자, 마지막으로 성공한 조회의 시작 시각
 * card: 이슈 정보 JSON { repository, number, state, pending, contentHash, updatedAt }
 */

module.exports.up = async (knex) => {
  await knex.schema.alterTable('board', (table) => {
    table.text('github_repository');
    table.timestamp('github_linked_at', true);
    table.timestamp('github_synced_at', true);
    table.bigInteger('github_linked_by_user_id');
  });

  await knex.schema.alterTable('card', (table) => {
    table.jsonb('github_issue');
  });
};

module.exports.down = async (knex) => {
  await knex.schema.alterTable('card', (table) => {
    table.dropColumn('github_issue');
  });

  await knex.schema.alterTable('board', (table) => {
    table.dropColumn('github_repository');
    table.dropColumn('github_linked_at');
    table.dropColumn('github_synced_at');
    table.dropColumn('github_linked_by_user_id');
  });
};
