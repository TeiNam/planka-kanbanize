/**
 * GitHub 동기화 통합 테스트용 가짜 GitHub 와 보드 픽스처.
 * sails 가 뜬 뒤에만 쓴다(모델 전역 사용).
 */

const crypto = require('crypto');

const { createTokenRemovedError } = require('../../utils/github-client');
const { encrypt } = require('../../utils/secret-box');

const HOUR_MS = 60 * 60 * 1000;

const WRITE_METHODS = ['createIssue', 'updateIssue'];

// 이슈 상태를 메모리에 들고 있는 가짜 GitHub. updated_at 은 지금부터 호출마다 1초씩 늘어난다.
const createFakeGithub = () => {
  const issues = new Map();
  let nextNumber = 1;
  let clock = Date.now();
  const tick = () => {
    clock += 1000;
    return new Date(clock).toISOString();
  };
  const snapshot = (number) => ({ number, ...issues.get(number) });
  // 주기 작업·카드 훅의 진짜 클라이언트처럼 요청마다 토큰을 보고, 지워졌으면(removeToken) 보내지 않는다(기록도 하지 않는다)
  let isTokenRemoved = false;
  const send = async (method) => {
    if (isTokenRemoved) {
      throw createTokenRemovedError('FAKE', method);
    }
  };

  const github = {
    calls: [],
    // 프로젝트 관리자가 토큰을 지운 것처럼 이후 요청을 보내지 않는다
    removeToken: () => {
      isTokenRemoved = true;
    },
    // 다음 updateIssue 한 번을 실패시킨다
    error: null,
    // listIssuesSince 를 실패시킨다
    listError: null,
    // listIssuesSince 가 페이지 상한에 걸린 것처럼 돌려줄 이어 받을 시각
    resumeSince: null,
    // getRepository 결과와 실패
    repository: { id: 1, full_name: 'o/r', private: true, archived: false, has_issues: true },
    repositoryError: null,
    async getRepository(repository) {
      await send('getRepository');
      github.calls.push({ method: 'getRepository', repository });

      if (github.repositoryError) {
        throw github.repositoryError;
      }

      return github.repository;
    },
    async createIssue(repository, { title, body }) {
      await send('createIssue');
      github.calls.push({ method: 'createIssue', repository, title, body });
      const number = nextNumber;
      nextNumber += 1;
      const now = tick();
      issues.set(number, {
        title,
        body,
        state: 'open',
        state_reason: null,
        created_at: now,
        updated_at: now,
      });
      return snapshot(number);
    },
    async getIssue(repository, number) {
      await send('getIssue');
      github.calls.push({ method: 'getIssue', repository, number });
      return snapshot(number);
    },
    async updateIssue(repository, number, fields) {
      await send('updateIssue');
      github.calls.push({ method: 'updateIssue', repository, number, fields });

      if (github.error) {
        const { error } = github;
        github.error = null;
        throw error;
      }

      issues.set(number, { ...issues.get(number), ...fields, updated_at: tick() });
      return snapshot(number);
    },
    async listIssuesSince(repository, since) {
      await send('listIssuesSince');
      github.calls.push({ method: 'listIssuesSince', repository, since });

      if (github.listError) {
        throw github.listError;
      }

      return {
        issues: [...issues.keys()].map(snapshot).filter((issue) => issue.updated_at >= since),
        resumeSince: github.resumeSince,
      };
    },
    // GitHub 쪽에서 일어난 변경을 흉내 낸다(updatedAt 을 주면 그 시각에 바뀐 것으로)
    remoteChange(number, fields, updatedAt = tick()) {
      issues.set(number, { ...issues.get(number), ...fields, updated_at: updatedAt });
      return snapshot(number);
    },
    // 저장된 값보다 오래된 조회 결과
    past(number, fields) {
      return {
        ...snapshot(number),
        ...fields,
        updated_at: new Date(Date.now() - HOUR_MS).toISOString(),
      };
    },
    methods: () => github.calls.map(({ method }) => method),
    // 변경 요청(이슈 생성·수정)만
    writeCalls: () => github.calls.filter(({ method }) => WRITE_METHODS.includes(method)),
    writes: () => github.writeCalls().map(({ method }) => method),
  };

  return github;
};

let seq = 0;

const createGithubUser = () =>
  User.create({
    email: `github-sync-${Date.now()}-${Math.random().toString(36).slice(2)}@test.com`,
    name: 'GitHub Sync User',
    role: User.Roles.ADMIN,
  }).fetch();

// API 키로 인증하는 사용자(로그인의 약관 동의 단계를 거치지 않게). 키 발급 엔드포인트는 관리자 전용이라 해시를 직접 심는다
const createApiKeyUser = async (label, role = User.Roles.BOARD_USER) => {
  const prefix = crypto.randomBytes(4).toString('hex');
  const apiKey = `${prefix}_${crypto.randomBytes(16).toString('hex')}`;
  const user = await User.create({
    email: `${label}-${prefix}@test.com`,
    name: label,
    role,
    apiKeyPrefix: prefix,
    apiKeyHash: sails.helpers.utils.hash(apiKey),
  }).fetch();

  return { user, apiKey };
};

const createFixture = async ({
  user,
  withDiscard = true,
  linkedAt = Date.now() - HOUR_MS,
  syncedAt = null,
  // 지금 버전이 연결한 보드는 저장소 id 를 갖는다(가짜 GitHub 저장소 id 1). 이전 버전 연결은 null 로.
  repositoryId = '1',
  syncError = null,
  publicConfirmed = false,
  // 그 프로젝트의 GitHub 토큰(평문). null 이면 넣지 않는다
  token = 'test-token',
} = {}) => {
  seq += 1;
  const project = await Project.create({ name: `GitHub Sync ${seq}` }).fetch();
  const board = await Board.create({
    projectId: project.id,
    position: 65536,
    name: `GitHub Sync Board ${seq}`,
    githubRepository: 'o/r',
    githubLinkedAt: new Date(linkedAt).toISOString(),
    githubSyncedAt: syncedAt && new Date(syncedAt).toISOString(),
    githubLinkedByUserId: user.id,
    githubRepositoryId: repositoryId,
    githubSyncError: syncError,
    githubPublicConfirmed: publicConfirmed,
  }).fetch();

  if (token) {
    await ProjectGithubSyncToken.qm.upsertOne(
      project.id,
      encrypt(token, sails.config.session.secret),
    );
  }

  const createList = (type, position, name) =>
    List.qm.createOne({ boardId: board.id, type, position, name });

  const backlog = await createList(List.Types.BACKLOG, 65536, 'Backlog');
  const task = await createList(List.Types.TASK, 131072, 'Doing');
  const closed = await createList(List.Types.CLOSED, 196608, 'Done');
  const discard = withDiscard ? await createList(List.Types.DISCARD, 262144, 'Discard') : null;
  const lists = await List.qm.getByBoardId(board.id);

  return { user, project, board, lists, backlog, task, closed, discard };
};

const createCard = (fixture, list, values = {}) =>
  Card.create({
    boardId: fixture.board.id,
    listId: list.id,
    creatorUserId: fixture.user.id,
    type: Card.Types.PROJECT,
    position: 65536,
    name: '카드',
    ...values,
  }).fetch();

// 통합 테스트는 Postgres 테스트 DB 에서만 돈다(카드 이동이 트랜잭션을 쓴다)
function skipUnlessPostgres() {
  if (sails.config.datastores.default.adapter !== 'sails-postgresql') {
    this.skip();
  }
}

module.exports = {
  HOUR_MS,
  createApiKeyUser,
  createFakeGithub,
  createGithubUser,
  createFixture,
  createCard,
  skipUnlessPostgres,
};
