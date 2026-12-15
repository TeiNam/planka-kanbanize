/**
 * GitHub 동기화 토큰 읽기: 프로젝트마다 프로젝트 설정에서 넣어 DB 에 암호화해 둔 값을 푼다.
 * Postgres 테스트 DB 에서만 돈다(실행법은 helpers/github-sync-sync-card.test.js 머리말).
 */

const { expect } = require('chai');

const { encrypt } = require('../../../utils/secret-box');
const { skipUnlessPostgres } = require('../../fixtures/github-sync');

const TOKEN = 'github_pat_11AAAAAAA0abcdefghijklmnopqrstuvwxyz';
const OTHER_TOKEN = 'github_pat_11BBBBBBB0abcdefghijklmnopqrstuvwxyz';

describe('helpers/github-sync/get-token', () => {
  let seq = 0;

  before(skipUnlessPostgres);

  const createProject = async () => {
    seq += 1;
    return Project.create({ name: `Get Token ${seq}` }).fetch();
  };

  const storeToken = (project, token, secret = sails.config.session.secret) =>
    ProjectGithubSyncToken.qm.upsertOne(project.id, encrypt(token, secret));

  const getToken = (project) => sails.helpers.githubSync.getToken.with({ projectId: project.id });

  const captureWarnings = async (fn) => {
    const warnings = [];
    const { warn } = sails.log;
    sails.log.warn = (...args) => warnings.push(args.join(' '));

    try {
      await fn();
    } finally {
      sails.log.warn = warn;
    }

    return warnings;
  };

  it('프로젝트마다 자기 토큰을 푼다', async () => {
    const first = await createProject();
    const second = await createProject();
    await storeToken(first, TOKEN);
    await storeToken(second, OTHER_TOKEN);

    expect(await getToken(first)).to.equal(TOKEN);
    expect(await getToken(second)).to.equal(OTHER_TOKEN);
  });

  it('넣은 토큰을 다시 넣으면 바꾼다(행은 하나)', async () => {
    const project = await createProject();
    await storeToken(project, TOKEN);
    await storeToken(project, OTHER_TOKEN);

    expect(await getToken(project)).to.equal(OTHER_TOKEN);
    expect(await ProjectGithubSyncToken.find({ projectId: project.id })).to.have.lengthOf(1);
  });

  it('토큰이 없는 프로젝트는 null', async () => {
    const project = await createProject();

    expect(await getToken(project)).to.equal(null);
  });

  it('SECRET_KEY 가 바뀌어 풀 수 없으면 null 이고, 경고에 값을 남기지 않는다', async () => {
    const project = await createProject();
    const stored = await storeToken(project, TOKEN, 'other-secret');
    let token;

    const warnings = await captureWarnings(async () => {
      token = await getToken(project);
    });

    expect(token).to.equal(null);
    expect(warnings).to.have.lengthOf(1);
    expect(warnings[0]).to.not.include(TOKEN);
    expect(warnings[0]).to.not.include(stored.token);
  });

  it('풀 수 없는 서로 다른 두 프로젝트 값은 각각 한 번씩만 경고한다', async () => {
    const first = await createProject();
    const second = await createProject();
    await storeToken(first, TOKEN, 'other-secret');
    await storeToken(second, OTHER_TOKEN, 'other-secret');

    const warnings = await captureWarnings(async () => {
      for (const project of [first, second, first, second, first, second]) {
        await getToken(project);
      }
    });

    expect(warnings).to.have.lengthOf(2);
  });

  it('프로젝트를 지우면 토큰 행도 지워진다', async () => {
    const project = await createProject();
    await storeToken(project, TOKEN);
    await Project.qm.deleteOne({ id: project.id });

    expect(await ProjectGithubSyncToken.qm.getOneByProjectId(project.id)).to.equal(null);
  });
});
