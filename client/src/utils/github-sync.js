/*!
 * Copyright (c) 2024 PLANKA Software GmbH
 * Licensed under the Fair Use License: https://github.com/plankanban/planka/blob/master/LICENSE.md
 */

// 카드의 이슈가 지금 이 보드와 동기화되는지. 연결을 끊었거나 다른 저장소에 연결했거나 서버에 토큰이 없으면
// 반영 대기는 영영 반영되지 않으므로 표시하지 않는다.
export const isGithubIssueSyncing = ({ board, githubIssue, isGithubSyncEnabled }) =>
  !!isGithubSyncEnabled && !!githubIssue && board.githubRepository === githubIssue.repository;

export default {
  isGithubIssueSyncing,
};
