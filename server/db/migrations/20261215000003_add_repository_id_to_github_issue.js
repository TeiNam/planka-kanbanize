/*!
 * Copyright (c) 2024 PLANKA Software GmbH
 * Licensed under the Fair Use License: https://github.com/plankanban/planka/blob/master/LICENSE.md
 */

/**
 * 카드 이슈 정보(card.github_issue)에 저장소 id(repositoryId)를 채운다.
 * 저장소 이름은 다른 저장소가 다시 쓸 수 있어, 이제 카드와 보드가 모두 id 를 알면 id 도 같아야 같은 저장소다.
 * 지금 연결된 보드에서 이름이 같은 이슈만 보드가 확인한 저장소 id 로 채운다. 보드 id 가 없거나
 * 저장소가 바뀐 것으로 확인된 보드(repositoryReplaced)의 카드는 어느 저장소인지 알 수 없어 그대로 둔다.
 */

module.exports.up = (knex) =>
  knex.raw(`
    UPDATE card
    SET github_issue = jsonb_set(
      card.github_issue,
      '{repositoryId}',
      to_jsonb(board.github_repository_id::text)
    )
    FROM board
    WHERE card.board_id = board.id
      AND card.github_issue IS NOT NULL
      AND card.github_issue->>'repositoryId' IS NULL
      AND card.github_issue->>'repository' = board.github_repository
      AND board.github_repository_id IS NOT NULL
      AND board.github_sync_error IS DISTINCT FROM 'repositoryReplaced'
  `);

module.exports.down = (knex) =>
  knex.raw(`
    UPDATE card
    SET github_issue = github_issue - 'repositoryId'
    WHERE github_issue IS NOT NULL
  `);
