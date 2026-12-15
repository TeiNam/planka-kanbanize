/*!
 * Copyright (c) 2024 PLANKA Software GmbH
 * Licensed under the Fair Use License: https://github.com/plankanban/planka/blob/master/LICENSE.md
 */

// 서버와 같은 기준(server/utils/github-sync.js): 연결한 사용자 문제는 카드 이동만 못 할 뿐 동기화를 멈추지 않는다
const NON_BLOCKING_SYNC_ERROR = 'linkedUserUnavailable';

// 보드가 저장소 id 를 알면 id 로 본다(이름은 바뀌거나 다른 저장소가 다시 쓴다). id 없는 옛 링크는 서버가 이슈
// 표식을 확인해 id 를 채우기 전까지(표식이 다르면 영영) 반영되지 않는다. 보드가 id 를 모르면 이름으로 본다.
const isSameRepository = (githubIssue, board) =>
  board.githubRepositoryId
    ? String(githubIssue.repositoryId) === String(board.githubRepositoryId)
    : githubIssue.repository === board.githubRepository;

// 카드의 이슈가 지금 이 보드와 동기화되는지. 연결을 끊었거나 다른 저장소에 연결했거나, 저장소 문제로 동기화가
// 멈췄거나 보드 프로젝트에 토큰이 없으면 반영 대기는 반영되지 않으므로 표시하지 않는다.
export const isGithubIssueSyncing = ({ board, githubIssue, isGithubSyncEnabled }) =>
  !!isGithubSyncEnabled &&
  !!githubIssue &&
  !!board.githubRepository &&
  (!board.githubSyncError || board.githubSyncError === NON_BLOCKING_SYNC_ERROR) &&
  isSameRepository(githubIssue, board);

export default {
  isGithubIssueSyncing,
};
