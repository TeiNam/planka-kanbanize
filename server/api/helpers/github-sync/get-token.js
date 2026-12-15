/**
 * 그 프로젝트가 지금 쓸 GitHub 동기화 토큰. 프로젝트 설정 → GitHub 에서 넣어 DB 에 암호화해 둔 값을 푼다.
 * 쓰는 곳(주기 작업·카드 훅·보드 연결)이 요청마다 부르므로 바꾸면 재시작 없이 바로 쓴다. 없거나 풀 수 없으면 null.
 */

const { decrypt } = require('../../../utils/secret-box');

// 풀 수 없는 값은 값마다 한 번만 경고한다(페이지 로드·카드 변경마다 같은 경고가 쌓이지 않게). 프로젝트가 여럿이라 모음으로 둔다.
const warnedUndecryptableTokens = new Set();

module.exports = {
  inputs: {
    projectId: {
      type: 'string',
      required: true,
    },
  },

  async fn(inputs) {
    const record = await ProjectGithubSyncToken.qm.getOneByProjectId(inputs.projectId);

    if (!record) {
      return null;
    }

    const token = decrypt(record.token, sails.config.session.secret);

    if (!token && !warnedUndecryptableTokens.has(record.token)) {
      warnedUndecryptableTokens.add(record.token);
      sails.log.warn(
        `[github-sync] 프로젝트 ${inputs.projectId} 의 GitHub 토큰을 풀지 못함(SECRET_KEY 가 바뀌었을 수 있음). 프로젝트 설정 → GitHub 에서 다시 넣어야 동기화한다`,
      );
    }

    return token;
  },
};
