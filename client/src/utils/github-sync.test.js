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

  it('보드와 이슈가 저장소 id 를 알면 id 로 본다(이름을 바꿔도 동기화 중, 이름을 다시 쓴 다른 저장소면 아님)', () => {
    const githubIssue = { ...ISSUE, repositoryId: '1' };
    const renamed = { githubRepository: 'o/renamed', githubRepositoryId: '1' };
    const replaced = { githubRepository: 'o/r', githubRepositoryId: '2' };

    expect(isGithubIssueSyncing({ board: renamed, githubIssue, isGithubSyncEnabled: true })).toBe(
      true,
    );
    expect(isGithubIssueSyncing({ board: replaced, githubIssue, isGithubSyncEnabled: true })).toBe(
      false,
    );
  });

  it('보드가 저장소 id 를 알면 id 없는 옛 링크는 서버가 표식을 확인해 id 를 채우기 전까지 동기화 중이 아니다', () => {
    const board = { githubRepository: 'o/r', githubRepositoryId: '1' };

    expect(isGithubIssueSyncing({ board, githubIssue: ISSUE, isGithubSyncEnabled: true })).toBe(
      false,
    );
  });

  it('저장소 문제로 동기화가 멈춘 보드는 동기화 중이 아니다(연결한 사용자 문제는 GitHub 로 보내는 건 계속한다)', () => {
    const paused = { ...BOARD, githubSyncError: 'publicRepositoryNotConfirmed' };
    const userUnavailable = { ...BOARD, githubSyncError: 'linkedUserUnavailable' };

    expect(
      isGithubIssueSyncing({ board: paused, githubIssue: ISSUE, isGithubSyncEnabled: true }),
    ).toBe(false);
    expect(
      isGithubIssueSyncing({
        board: userUnavailable,
        githubIssue: ISSUE,
        isGithubSyncEnabled: true,
      }),
    ).toBe(true);
  });
});
