/*!
 * Copyright (c) 2024 PLANKA Software GmbH
 * Licensed under the Fair Use License: https://github.com/plankanban/planka/blob/master/LICENSE.md
 */

import { isGithubIssueSyncing } from './github-sync';

const ISSUE = { repository: 'o/r', number: 1, pending: true };
const BOARD = { githubRepository: 'o/r' };

describe('isGithubIssueSyncing', () => {
  it('보드가 그 저장소와 연결돼 있고 서버 동기화가 켜져 있으면 동기화 중이다', () => {
    expect(
      isGithubIssueSyncing({ board: BOARD, githubIssue: ISSUE, isGithubSyncEnabled: true }),
    ).toBe(true);
  });

  it('서버에 토큰이 없으면(동기화 꺼짐) 같은 저장소라도 동기화 중이 아니다', () => {
    expect(
      isGithubIssueSyncing({ board: BOARD, githubIssue: ISSUE, isGithubSyncEnabled: false }),
    ).toBe(false);
  });

  it('연결을 끊었거나 다른 저장소에 연결했으면 동기화 중이 아니다', () => {
    const unlinked = { githubRepository: null };
    const other = { githubRepository: 'o/other' };

    expect(
      isGithubIssueSyncing({ board: unlinked, githubIssue: ISSUE, isGithubSyncEnabled: true }),
    ).toBe(false);
    expect(
      isGithubIssueSyncing({ board: other, githubIssue: ISSUE, isGithubSyncEnabled: true }),
    ).toBe(false);
  });

  it('이슈가 없는 카드는 동기화 중이 아니다', () => {
    expect(
      isGithubIssueSyncing({ board: BOARD, githubIssue: null, isGithubSyncEnabled: true }),
    ).toBe(false);
  });
});
