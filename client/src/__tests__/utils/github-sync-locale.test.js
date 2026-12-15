import enUS from '../../locales/en-US/core';
import koKR from '../../locales/ko-KR/core';

// GitHub 토큰은 프로젝트 설정에만 있다. 없앤 서버 전체 토큰(관리 화면·환경변수)을 안내하면 고칠 길을 잃는다.
describe('GitHub 동기화 안내 문구', () => {
  it.each([
    ['en-US', enUS, /Project settings/],
    ['ko-KR', koKR, /프로젝트 설정/],
  ])('%s 토큰 거절 안내는 프로젝트 설정을 가리킨다', (_, locale, projectSettings) => {
    const message = locale.translation.common.githubSyncErrorUnauthorized;

    expect(message).toMatch(projectSettings);
    expect(JSON.stringify(locale.translation)).not.toMatch(/GITHUB_SYNC_TOKEN/);
  });
});
