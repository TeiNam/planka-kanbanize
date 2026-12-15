/**
 * 지금 쓸 GitHub 동기화 토큰. 환경변수 GITHUB_SYNC_TOKEN 이 이기고, 없으면 관리 화면에서 넣어 DB 에 암호화해 둔 값을 푼다.
 * 쓰는 곳(주기 작업·카드 훅·보드 연결)이 매번 부르므로 바꾸면 재시작 없이 바로 쓴다. 없으면 null.
 */

const { decrypt } = require('../../../utils/secret-box');

module.exports = {
  async fn() {
    if (sails.config.custom.githubSyncToken) {
      return sails.config.custom.githubSyncToken;
    }

    const config = await Config.qm.getOneMain();

    if (!config || !config.githubSyncToken) {
      return null;
    }

    const token = decrypt(config.githubSyncToken, sails.config.session.secret);

    if (!token) {
      sails.log.warn(
        '[github-sync] 저장된 GitHub 토큰을 풀지 못함(SECRET_KEY 가 바뀌었을 수 있음). 관리 화면에서 다시 넣어야 동기화한다',
      );
    }

    return token;
  },
};
