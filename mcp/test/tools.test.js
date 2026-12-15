// MCP 도구 테스트 — InMemory 전송으로 실제 MCP 클라이언트가 도구를 부르는 것처럼 확인한다

import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { InMemoryTransport } from '@modelcontextprotocol/sdk/inMemory.js';
import { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';

import { PlankaApiError, createPlankaClient } from '../src/planka-client.js';
import { registerTools } from '../src/tools.js';

const API_KEY = 'abcd1234_secretsecretsecretsecretsecretse';

// "METHOD 경로" 별 응답을 정해 두는 가짜 Planka 클라이언트
const createFakeClient = (routes) => {
  const calls = [];

  return {
    calls,
    async request(method, path, { signal, ...options } = {}) {
      // 실제 클라이언트처럼 이미 취소된 요청은 보내지 않는다
      if (signal && signal.aborted) {
        throw new Error(`${method} ${path} cancelled; the request was not sent`);
      }

      calls.push({ method, path, ...options });
      const route = routes[`${method} ${path}`];

      if (!route) {
        throw new PlankaApiError({ status: 404, code: 'E_NOT_FOUND', message: 'Not found' });
      }

      return typeof route === 'function' ? route({ ...options, signal }) : route;
    },
  };
};

// JSON.stringify 는 아주 깊게 중첩된 값에서 스택을 넘길 수 있다(Node 24 이하는 늘, Node 25 이후도 값 모양에 따라)
const canStringify = (text) => {
  try {
    JSON.stringify(JSON.parse(text));
    return true;
  } catch {
    return false;
  }
};

// 실제로 기다리지 않는 가짜 시계: sleep 과 advance(요청에 걸린 시간 흉내)만 시간을 옮긴다
const createClock = () => {
  let time = 0;

  return {
    now: () => time,
    sleep: async (ms) => {
      time += ms;
    },
    advance: (ms) => {
      time += ms;
    },
  };
};

const connect = async (
  client,
  { catalog = [], githubWaitMs = 3000, clock = createClock() } = {},
) => {
  const server = new McpServer({ name: 'planka-test', version: '0.0.0' });
  registerTools(server, { client, catalog, sleep: clock.sleep, now: clock.now, githubWaitMs });

  const [clientTransport, serverTransport] = InMemoryTransport.createLinkedPair();
  const mcpClient = new Client({ name: 'test-client', version: '0.0.0' });
  await Promise.all([server.connect(serverTransport), mcpClient.connect(clientTransport)]);

  return mcpClient;
};

const call = async (mcpClient, name, args = {}) => {
  const result = await mcpClient.callTool({ name, arguments: args });
  const { text } = result.content[0];

  return { isError: !!result.isError, text, data: result.isError ? null : JSON.parse(text) };
};

const EMPTY_LIST_10 = { item: { id: '10' }, included: { cards: [] } };

const LINKED_CARD_ROUTES = {
  'GET /api/lists/10': EMPTY_LIST_10,
  'POST /api/lists/10/cards': ({ body }) => ({
    item: { id: '100', boardId: '1', listId: '10', name: body.name, githubIssue: null },
  }),
  'GET /api/boards/1': {
    item: { id: '1', githubRepository: 'o/r' },
    included: { projects: [{ id: '9', isGithubSyncTokenSet: true }] },
  },
};

// 저장소는 연결됐지만 프로젝트에 GitHub 토큰이 없는 보드
const TOKENLESS_BOARD_1 = {
  'GET /api/boards/1': {
    item: { id: '1', githubRepository: 'o/r' },
    included: { projects: [{ id: '9', isGithubSyncTokenSet: false }] },
  },
};

// 보드 조회를 ms 만큼 늦춘다(취소되면 그만둔다)
const delayedLinkedBoard = (ms) => ({ signal } = {}) =>
  new Promise((resolve, reject) => {
    const timer = setTimeout(() => resolve(LINKED_CARD_ROUTES['GET /api/boards/1']), ms);
    signal?.addEventListener('abort', () => {
      clearTimeout(timer);
      reject(signal.reason);
    });
  });

describe('registerTools', () => {
  it('도구 7개를 등록하고 범용 요청은 파괴적일 수 있다고 알린다', async () => {
    const mcpClient = await connect(createFakeClient({}));

    const { tools } = await mcpClient.listTools();

    assert.deepEqual(tools.map(({ name }) => name).sort(), [
      'planka_add_comment',
      'planka_create_card',
      'planka_get_board',
      'planka_list_endpoints',
      'planka_list_projects',
      'planka_request',
      'planka_update_card',
    ]);
    assert.equal(
      tools.find(({ name }) => name === 'planka_request').annotations.destructiveHint,
      true,
    );
    assert.equal(
      tools.find(({ name }) => name === 'planka_get_board').annotations.readOnlyHint,
      true,
    );
    // 이름·설명을 덮어쓰거나 지울 수 있으므로 추가만 하는 도구가 아니다
    assert.equal(
      tools.find(({ name }) => name === 'planka_update_card').annotations.destructiveHint,
      true,
    );
  });

  it('안내 문구: 다른 저장소 PR 에서도 닫히는 Closes, 멈춘 동기화 예외, 내부 엔드포인트 제외', async () => {
    const mcpClient = await connect(createFakeClient({}));

    const { tools } = await mcpClient.listTools();
    const describe_ = (toolName) => tools.find(({ name }) => name === toolName).description;

    // "Closes #12" 는 PR 이 있는 저장소의 #12 를 닫는다(카드 이슈가 다른 저장소면 엉뚱한 이슈)
    assert.match(describe_('planka_create_card'), /Closes <owner>\/<repo>#<number>/);
    assert.match(describe_('planka_update_card'), /githubSyncError/);
    assert.match(describe_('planka_list_endpoints'), /\/api\/_internal\//);
  });

  it('planka_list_projects 는 프로젝트마다 보드를 묶어 돌려준다', async () => {
    const client = createFakeClient({
      'GET /api/projects': {
        items: [{ id: 'p1', name: '프로젝트' }],
        included: {
          boards: [
            { id: 'b1', projectId: 'p1', name: '보드', githubRepository: 'o/r' },
            { id: 'b2', projectId: 'p2', name: '다른 프로젝트 보드' },
          ],
        },
      },
    });
    const mcpClient = await connect(client);

    const { data } = await call(mcpClient, 'planka_list_projects');

    assert.deepEqual(data, {
      projects: [
        {
          id: 'p1',
          name: '프로젝트',
          boards: [{ id: 'b1', name: '보드', githubRepository: 'o/r' }],
        },
      ],
    });
  });

  it('planka_get_board 는 연결 저장소·동기화 오류·리스트·카드(이슈 번호)·라벨 요약을 돌려준다', async () => {
    const client = createFakeClient({
      'GET /api/boards/1': {
        item: {
          id: '1',
          projectId: 'p1',
          name: '보드',
          githubRepository: 'o/r',
          githubSyncedAt: null,
          githubSyncError: 'repositoryArchived',
        },
        included: {
          lists: [{ id: '10', name: '할 일', type: 'task', position: 65536, extra: 'x' }],
          cards: [
            {
              id: '100',
              name: '카드',
              listId: '10',
              dueDate: null,
              description: '긴 설명',
              githubIssue: { repository: 'o/r', number: 7, state: 'open', pending: false },
            },
            { id: '101', name: '이슈 없음', listId: '10', githubIssue: null },
          ],
          labels: [{ id: 'l1', name: '버그', color: 'berry-red', boardId: '1' }],
        },
      },
    });
    const mcpClient = await connect(client);

    const { data } = await call(mcpClient, 'planka_get_board', { boardId: '1' });

    assert.deepEqual(data, {
      board: {
        id: '1',
        projectId: 'p1',
        name: '보드',
        githubRepository: 'o/r',
        githubSyncedAt: null,
        githubSyncError: 'repositoryArchived',
      },
      lists: [{ id: '10', name: '할 일', type: 'task', position: 65536, parentListId: null }],
      cards: [
        {
          id: '100',
          name: '카드',
          listId: '10',
          dueDate: null,
          githubIssue: { number: 7, state: 'open', pending: false },
        },
        { id: '101', name: '이슈 없음', listId: '10', dueDate: null, githubIssue: null },
      ],
      labels: [{ id: 'l1', name: '버그', color: 'berry-red' }],
    });
  });

  it('planka_create_card 는 연결된 보드에서 이슈 번호가 저장될 때까지 기다려 돌려준다', async () => {
    let cardReads = 0;
    const client = createFakeClient({
      ...LINKED_CARD_ROUTES,
      'GET /api/cards/100': () => {
        cardReads += 1;
        return {
          item: {
            id: '100',
            githubIssue:
              cardReads < 2
                ? null
                : { repository: 'o/r', number: 7, state: 'open', pending: false },
          },
        };
      },
    });
    const mcpClient = await connect(client);

    const { data } = await call(mcpClient, 'planka_create_card', {
      listId: '10',
      name: '버그 고치기',
    });

    // 빈 리스트면 위치 간격 하나(65536)
    assert.deepEqual(
      client.calls.find(({ method }) => method === 'POST'),
      {
        method: 'POST',
        path: '/api/lists/10/cards',
        body: { type: 'project', name: '버그 고치기', position: 65536 },
      },
    );
    assert.equal(data.card.id, '100');
    assert.deepEqual(data.githubIssue, {
      repository: 'o/r',
      number: 7,
      state: 'open',
      url: 'https://github.com/o/r/issues/7',
    });
  });

  it('planka_create_card 는 리스트 맨 위 카드 위치의 절반에 만든다', async () => {
    // 화면에서 맨 위로 끌어 올린 카드는 65536 보다 작은 위치를 갖는다
    const client = createFakeClient({
      ...LINKED_CARD_ROUTES,
      ...TOKENLESS_BOARD_1,
      'GET /api/lists/10': {
        item: { id: '10' },
        included: {
          cards: [
            { id: '6', position: 65536 },
            { id: '5', position: 32768 },
          ],
        },
      },
    });
    const mcpClient = await connect(client);

    await call(mcpClient, 'planka_create_card', { listId: '10', name: '맨 위' });

    assert.equal(client.calls.find(({ method }) => method === 'POST').body.position, 16384);
  });

  it('planka_create_card 는 카드를 읽는 데 걸린 시간도 기다린 시간에 센다', async () => {
    const clock = createClock();
    const client = createFakeClient({
      ...LINKED_CARD_ROUTES,
      'GET /api/cards/100': () => {
        clock.advance(2000);
        return { item: { id: '100', githubIssue: null } };
      },
    });
    const mcpClient = await connect(client, { githubWaitMs: 3000, clock });

    const { data } = await call(mcpClient, 'planka_create_card', { listId: '10', name: '할 일' });

    assert.equal(data.githubIssue, null);
    // 바로 읽고(2초) 남은 1초를 쉰 뒤 마감에 한 번 더 읽는다. 읽은 시간을 안 세면 더 많이 읽는다.
    assert.equal(client.calls.filter(({ path }) => path === '/api/cards/100').length, 2);
  });

  it('planka_create_card 는 보드 동기화가 멈춰 있으면(githubSyncError) 기다리지 않고 이유를 알린다', async () => {
    const client = createFakeClient({
      ...LINKED_CARD_ROUTES,
      'GET /api/boards/1': {
        item: { id: '1', githubRepository: 'o/r', githubSyncError: 'repositoryArchived' },
        included: LINKED_CARD_ROUTES['GET /api/boards/1'].included,
      },
    });
    const mcpClient = await connect(client);

    const { data } = await call(mcpClient, 'planka_create_card', { listId: '10', name: '할 일' });

    assert.equal(data.githubIssue, null);
    assert.match(data.note, /repositoryArchived/);
    assert.ok(!client.calls.some(({ path }) => path === '/api/cards/100'));
  });

  it('planka_create_card 는 연결 사용자 문제(linkedUserUnavailable)만 있으면 이슈를 기다린다', async () => {
    // 서버는 이때도 카드 → 이슈 반영을 계속한다
    const client = createFakeClient({
      ...LINKED_CARD_ROUTES,
      'GET /api/boards/1': {
        item: { id: '1', githubRepository: 'o/r', githubSyncError: 'linkedUserUnavailable' },
        included: LINKED_CARD_ROUTES['GET /api/boards/1'].included,
      },
      'GET /api/cards/100': {
        item: {
          id: '100',
          githubIssue: { repository: 'o/r', number: 8, state: 'open', pending: false },
        },
      },
    });
    const mcpClient = await connect(client);

    const { data } = await call(mcpClient, 'planka_create_card', { listId: '10', name: '할 일' });

    assert.equal(data.githubIssue.number, 8);
  });

  it('planka_create_card 는 번호 없는 이슈 정보로 링크를 만들지 않는다', async () => {
    const client = createFakeClient({
      'GET /api/lists/10': EMPTY_LIST_10,
      'POST /api/lists/10/cards': {
        item: {
          id: '100',
          boardId: '1',
          listId: '10',
          name: '할 일',
          githubIssue: { repository: 'o/r', number: null, state: 'open', pending: true },
        },
      },
    });
    const mcpClient = await connect(client);

    const { data } = await call(mcpClient, 'planka_create_card', {
      listId: '10',
      name: '할 일',
      waitForGithubIssue: false,
    });

    assert.equal(data.githubIssue, null);
  });

  it('planka_create_card 는 GitHub 에 연결 안 된 보드면 기다리지 않는다', async () => {
    const client = createFakeClient({
      ...LINKED_CARD_ROUTES,
      'GET /api/boards/1': { item: { id: '1', githubRepository: null }, included: {} },
    });
    const mcpClient = await connect(client);

    const { data } = await call(mcpClient, 'planka_create_card', { listId: '10', name: '할 일' });

    assert.equal(data.githubIssue, null);
    assert.ok(!client.calls.some(({ path }) => path === '/api/cards/100'));
  });

  it('planka_create_card 는 프로젝트에 GitHub 토큰이 없으면 이슈를 기다리지 않는다', async () => {
    const client = createFakeClient({ ...LINKED_CARD_ROUTES, ...TOKENLESS_BOARD_1 });
    const mcpClient = await connect(client);

    const { data } = await call(mcpClient, 'planka_create_card', { listId: '10', name: '할 일' });

    assert.equal(data.githubIssue, null);
    assert.ok(!client.calls.some(({ path }) => path === '/api/cards/100'));
    assert.ok(!client.calls.some(({ path }) => path === '/api/bootstrap'));
  });

  it('planka_create_card 는 제한 시간 안에 이슈가 없으면 githubIssue null 과 안내를 준다', async () => {
    const client = createFakeClient({
      ...LINKED_CARD_ROUTES,
      'GET /api/cards/100': { item: { id: '100', githubIssue: null } },
    });
    const mcpClient = await connect(client, { githubWaitMs: 3000 });

    const { data } = await call(mcpClient, 'planka_create_card', { listId: '10', name: '할 일' });

    assert.equal(data.githubIssue, null);
    assert.match(data.note, /GitHub issue/);
    // 바로 한 번, 그 뒤 1초마다(0·1·2·3초)
    assert.equal(client.calls.filter(({ path }) => path === '/api/cards/100').length, 4);
  });

  it('planka_create_card 는 카드를 만든 뒤 이슈 확인이 실패해도 오류 대신 카드 id 를 돌려준다', async () => {
    // 오류로 돌려주면 에이전트가 다시 만들어 카드·이슈가 겹친다
    const client = createFakeClient({
      ...LINKED_CARD_ROUTES,
      'GET /api/cards/100': () => {
        throw new PlankaApiError({ status: 502, code: null, message: 'Bad gateway' });
      },
    });
    const mcpClient = await connect(client);

    const { isError, data } = await call(mcpClient, 'planka_create_card', {
      listId: '10',
      name: '할 일',
    });

    assert.equal(isError, false);
    assert.equal(data.card.id, '100');
    assert.equal(data.githubIssue, null);
    assert.match(data.note, /Do not create it again/);
    assert.equal(client.calls.filter(({ method }) => method === 'POST').length, 1);
  });

  it('planka_create_card 를 취소하면 리스트를 읽던 중이었어도 카드를 만들지 않는다', async () => {
    let releaseList;
    const client = createFakeClient({
      ...LINKED_CARD_ROUTES,
      'GET /api/lists/10': () =>
        new Promise((resolve) => {
          releaseList = () => resolve(EMPTY_LIST_10);
        }),
    });
    const mcpClient = await connect(client);
    const controller = new AbortController();
    const settle = () =>
      new Promise((resolve) => {
        setTimeout(resolve, 20);
      });

    const pending = mcpClient.callTool(
      { name: 'planka_create_card', arguments: { listId: '10', name: '취소한 카드' } },
      undefined,
      { signal: controller.signal },
    );
    await settle();
    controller.abort();
    await assert.rejects(pending);
    // 취소 알림이 서버에 닿은 뒤 리스트 조회가 끝난다
    await settle();
    releaseList();
    await settle();

    assert.ok(!client.calls.some(({ method }) => method === 'POST'));
  });

  it('planka_create_card 의 이슈 대기는 마감에 걸린 조회도 끊어 제한 시간 안에 돌려준다', async () => {
    // 실제 시간으로 잰다: 첫 조회는 1초 뒤 시작해 3초 걸리고, 대기 상한은 1.5초다
    const client = createFakeClient({
      ...LINKED_CARD_ROUTES,
      'GET /api/cards/100': ({ signal }) =>
        new Promise((resolve, reject) => {
          const timer = setTimeout(() => resolve({ item: { id: '100', githubIssue: null } }), 3000);
          signal?.addEventListener('abort', () => {
            clearTimeout(timer);
            reject(signal.reason);
          });
        }),
    });
    const realClock = {
      now: Date.now,
      sleep: (ms) =>
        new Promise((resolve) => {
          setTimeout(resolve, ms);
        }),
    };
    const mcpClient = await connect(client, { githubWaitMs: 1500, clock: realClock });
    const startedAt = Date.now();

    const { data } = await call(mcpClient, 'planka_create_card', { listId: '10', name: 'A' });
    const elapsed = Date.now() - startedAt;

    assert.equal(data.githubIssue, null);
    assert.match(data.note, /not created yet/);
    assert.ok(elapsed < 2500, `${elapsed}ms`);
  });

  it('planka_create_card 의 이슈 대기 마감은 보드 확인 조회부터 센다', async () => {
    // 실제 시간으로 잰다: 보드 조회가 3초 걸리고, 대기 상한은 1.5초다
    const client = createFakeClient({
      ...LINKED_CARD_ROUTES,
      'GET /api/boards/1': delayedLinkedBoard(3000),
    });
    const realClock = {
      now: Date.now,
      sleep: (ms) =>
        new Promise((resolve) => {
          setTimeout(resolve, ms);
        }),
    };
    const mcpClient = await connect(client, { githubWaitMs: 1500, clock: realClock });
    const startedAt = Date.now();

    const { data } = await call(mcpClient, 'planka_create_card', { listId: '10', name: 'A' });
    const elapsed = Date.now() - startedAt;

    assert.equal(data.card.id, '100');
    assert.equal(data.githubIssue, null);
    assert.match(data.note, /not created yet/);
    assert.match(data.note, /GET \/api\/cards\/100/);
    assert.ok(elapsed < 2500, `${elapsed}ms`);
  });

  it('planka_create_card 는 보드 확인이 늦어도 마감 전에 카드를 한 번은 읽는다', async () => {
    // 실제 시간: 보드 조회가 1.3초 걸리고 대기 상한은 1.5초다. 이슈는 그사이 이미 만들어졌다.
    const client = createFakeClient({
      ...LINKED_CARD_ROUTES,
      'GET /api/boards/1': delayedLinkedBoard(1300),
      'GET /api/cards/100': {
        item: { id: '100', githubIssue: { repository: 'o/r', number: 7, state: 'open' } },
      },
    });
    const realClock = {
      now: Date.now,
      sleep: (ms) =>
        new Promise((resolve) => {
          setTimeout(resolve, ms);
        }),
    };
    const mcpClient = await connect(client, { githubWaitMs: 1500, clock: realClock });

    const { data } = await call(mcpClient, 'planka_create_card', { listId: '10', name: 'A' });

    assert.equal(data.githubIssue && data.githubIssue.number, 7);
  });

  it('planka_update_card 는 위치 없이 옮기면 옮길 리스트 맨 위(자기 자신 제외)로 보낸다', async () => {
    const client = createFakeClient({
      'GET /api/lists/20': {
        item: { id: '20' },
        included: {
          cards: [
            { id: '100', position: 100 },
            { id: '7', position: 4096 },
          ],
        },
      },
      'PATCH /api/cards/100': ({ body }) => ({ item: { id: '100', listId: body.listId } }),
    });
    const mcpClient = await connect(client);

    await call(mcpClient, 'planka_update_card', { cardId: '100', listId: '20' });

    assert.deepEqual(client.calls.find(({ method }) => method === 'PATCH').body, {
      listId: '20',
      position: 2048,
    });
  });

  it('planka_update_card 는 빈 리스트로 옮기면 65536, 위치를 주면 리스트를 읽지 않는다', async () => {
    const client = createFakeClient({
      'GET /api/lists/20': { item: { id: '20' }, included: { cards: [] } },
      'PATCH /api/cards/100': ({ body }) => ({ item: { id: '100', listId: body.listId } }),
    });
    const mcpClient = await connect(client);

    await call(mcpClient, 'planka_update_card', { cardId: '100', listId: '20' });
    const callsBefore = client.calls.length;
    await call(mcpClient, 'planka_update_card', { cardId: '100', listId: '20', position: 5 });

    const patches = client.calls.filter(({ method }) => method === 'PATCH');
    assert.deepEqual(patches[0].body, { listId: '20', position: 65536 });
    assert.deepEqual(patches[1].body, { listId: '20', position: 5 });
    assert.equal(client.calls.length, callsBefore + 1);
  });

  it('planka_update_card 는 바꿀 값이 없으면 요청하지 않고 오류를 돌려준다', async () => {
    const client = createFakeClient({});
    const mcpClient = await connect(client);

    const result = await call(mcpClient, 'planka_update_card', { cardId: '100' });

    assert.equal(result.isError, true);
    assert.equal(client.calls.length, 0);
  });

  it('planka_add_comment 는 카드에 댓글을 단다', async () => {
    const client = createFakeClient({
      'POST /api/cards/100/comments': ({ body }) => ({
        item: { id: 'c1', cardId: '100', ...body },
      }),
    });
    const mcpClient = await connect(client);

    const { data } = await call(mcpClient, 'planka_add_comment', {
      cardId: '100',
      text: 'PR 올림',
    });

    assert.deepEqual(client.calls[0].body, { text: 'PR 올림' });
    assert.equal(data.comment.text, 'PR 올림');
  });

  it('쓰기 도구는 성공 응답에 item 이나 그 id 가 없으면(빈 2xx·빈 id 등) 반영됐을 수 있다고 알린다(다시 보내 겹치지 않게)', async () => {
    const callWrites = async (response) => {
      const mcpClient = await connect(
        createFakeClient({
          'GET /api/lists/10': EMPTY_LIST_10,
          'POST /api/lists/10/cards': response,
          'PATCH /api/cards/100': response,
          'POST /api/cards/100/comments': response,
        }),
      );

      return [
        await call(mcpClient, 'planka_create_card', { listId: '10', name: '할 일' }),
        await call(mcpClient, 'planka_update_card', { cardId: '100', name: '새 이름' }),
        await call(mcpClient, 'planka_add_comment', { cardId: '100', text: 'PR 올림' }),
      ];
    };

    const results = [
      ...(await callWrites({})),
      ...(await callWrites({ item: {} })),
      ...(await callWrites({ item: { id: ' ' } })),
      // Planka id 는 숫자 문자열이다. 문자열이 아닌 값(false·0)도 id 가 없는 것으로 본다
      ...(await callWrites({ item: { id: false } })),
      ...(await callWrites({ item: { id: 0 } })),
    ];

    results.forEach(({ isError, text }) => {
      assert.equal(isError, true);
      assert.match(text, /^The request may have been applied; check before retrying\./);
      assert.match(text, /no item id/);
    });
  });

  it('id 자리에 숫자가 아닌 값은 요청 전에 막는다', async () => {
    const client = createFakeClient({});
    const mcpClient = await connect(client);

    const result = await call(mcpClient, 'planka_get_board', { boardId: '1/../../config' });

    assert.equal(result.isError, true);
    assert.equal(client.calls.length, 0);
  });

  it('결과가 너무 크면 앞부분만 주고 요청은 성공했다고 잘린 사실을 알린다', async () => {
    const client = createFakeClient({ 'GET /api/huge': { items: ['x'.repeat(300000)] } });
    const mcpClient = await connect(client);

    const result = await mcpClient.callTool({
      name: 'planka_request',
      arguments: { method: 'GET', path: '/api/huge' },
    });
    const { text } = result.content[0];

    assert.ok(text.length < 110000, String(text.length));
    assert.match(text, /truncated/);
    assert.match(text, /not valid JSON/);
    assert.match(text, /succeeded/);
  });

  it('결과를 자를 때 이모지 같은 서로게이트 쌍을 반으로 가르지 않는다', async () => {
    // 상한 바로 앞에서 이모지(UTF-16 두 단위)가 시작하는 문자열 결과
    const client = createFakeClient({
      'GET /api/emoji': `${'x'.repeat(99999)}😀${'y'.repeat(10)}`,
    });
    const mcpClient = await connect(client);

    const result = await mcpClient.callTool({
      name: 'planka_request',
      arguments: { method: 'GET', path: '/api/emoji' },
    });
    const [kept] = result.content[0].text.split('\n…[truncated');

    // 실패 시 10만 자를 찍지 않게 길이와 끝 글자만 본다
    assert.equal(kept.length, 99999);
    assert.ok(!/[\uD800-\uDBFF]$/.test(kept));
  });

  it('planka_list_endpoints 는 검색어로 거른 엔드포인트를 줄마다 하나씩 돌려준다', async () => {
    const catalog = [
      {
        method: 'POST',
        path: '/api/lists/:listId/cards',
        action: 'cards/create',
        summary: 'Create card',
      },
      { method: 'GET', path: '/api/projects', action: 'projects/index', summary: 'Get projects' },
    ];
    const mcpClient = await connect(createFakeClient({}), { catalog });

    const result = await mcpClient.callTool({
      name: 'planka_list_endpoints',
      arguments: { query: 'card' },
    });

    assert.equal(
      result.content[0].text,
      'POST /api/lists/:listId/cards — Create card (cards/create)',
    );
  });

  it('planka_list_endpoints 는 목록을 못 읽었으면 오류로 알린다', async () => {
    const mcpClient = await connect(createFakeClient({}), { catalog: null });

    const result = await call(mcpClient, 'planka_list_endpoints');

    assert.equal(result.isError, true);
    assert.match(result.text, /catalog/);
  });
});

describe('planka_request (실제 REST 클라이언트 + 가짜 fetch)', () => {
  const connectWithFetch = (fetchImpl) =>
    connect(createPlankaClient({ baseUrl: 'http://planka:1337', apiKey: API_KEY, fetchImpl }));

  it('위험한 경로는 fetch 전에 오류 결과로 돌려준다', async () => {
    const calls = [];
    const mcpClient = await connectWithFetch(async (...args) => {
      calls.push(args);
      return new Response('{}', { status: 200 });
    });

    for (const path of ['/api/../config', '//evil.com/x', 'https://evil.com/api/x', '/api/x?y=1']) {
      // eslint-disable-next-line no-await-in-loop
      const result = await call(mcpClient, 'planka_request', { method: 'GET', path });

      assert.equal(result.isError, true, path);
      assert.match(result.text, /Invalid path/);
    }

    assert.equal(calls.length, 0);
  });

  it('오류 결과도 길이 상한을 넘지 않는다(잘못된 긴 경로를 그대로 되돌려주지 않음)', async () => {
    const mcpClient = await connectWithFetch(async () => new Response('{}', { status: 200 }));

    const result = await call(mcpClient, 'planka_request', {
      method: 'GET',
      path: 'x'.repeat(100001),
    });

    assert.equal(result.isError, true);
    assert.ok(result.text.length < 101000, String(result.text.length));
    assert.match(result.text, /truncated/);
  });

  it('서버 4xx 는 status·code·message·problems 를 담은 오류 결과', async () => {
    const mcpClient = await connectWithFetch(
      async () =>
        new Response(
          JSON.stringify({
            code: 'E_MISSING_OR_INVALID_PARAMS',
            message: 'Missing params',
            problems: ['"name" is required'],
          }),
          { status: 400 },
        ),
    );

    const result = await call(mcpClient, 'planka_request', {
      method: 'POST',
      path: '/api/lists/1/cards',
      body: {},
    });

    assert.equal(result.isError, true);
    assert.deepEqual(JSON.parse(result.text), {
      error: 'Missing params',
      status: 400,
      code: 'E_MISSING_OR_INVALID_PARAMS',
      problems: ['"name" is required'],
    });
  });

  it('서버가 꺼져 있어도 오류 결과만 돌려주고(키 없이) 다음 호출을 계속 받는다', async () => {
    let isDown = true;
    const mcpClient = await connectWithFetch(async () => {
      if (isDown) {
        throw new TypeError(`fetch failed ${API_KEY}`, {
          cause: Object.assign(new Error('connect ECONNREFUSED'), { code: 'ECONNREFUSED' }),
        });
      }

      return new Response(JSON.stringify({ items: [] }), { status: 200 });
    });

    const down = await call(mcpClient, 'planka_request', { method: 'GET', path: '/api/projects' });
    isDown = false;
    const up = await call(mcpClient, 'planka_request', { method: 'GET', path: '/api/projects' });

    assert.equal(down.isError, true);
    assert.match(down.text, /ECONNREFUSED/);
    assert.ok(!down.text.includes(API_KEY));
    assert.deepEqual(up.data, { items: [] });
  });

  it('깊게 중첩된 응답도 오류로 바꾸지 않고 돌려준다(이 Node 가 직렬화하지 못하면 이유를 알린다)', async () => {
    const depth = 10000;
    const deep = `${'{"a":'.repeat(depth)}1${'}'.repeat(depth)}`;
    const mcpClient = await connectWithFetch(
      async () =>
        new Response(deep, { status: 200, headers: { 'Content-Type': 'application/json' } }),
    );

    const result = await mcpClient.callTool({
      name: 'planka_request',
      arguments: { method: 'GET', path: '/api/x' },
    });

    if (canStringify(deep)) {
      assert.ok(!result.isError, result.content[0].text.slice(0, 200));
      return;
    }

    assert.ok(result.isError);
    assert.match(result.content[0].text, /nested too deeply/);
  });

  it('쓰기 요청의 5xx 오류 결과가 길어 잘려도 반영됐을 수 있다는 안내는 남긴다', async () => {
    const mcpClient = await connectWithFetch(
      async () =>
        new Response(JSON.stringify({ message: 'x'.repeat(150000) }), {
          status: 500,
          headers: { 'Content-Type': 'application/json' },
        }),
    );

    const result = await call(mcpClient, 'planka_request', {
      method: 'POST',
      path: '/api/lists/1/cards',
      body: { name: 'A' },
    });

    assert.equal(result.isError, true);
    assert.match(result.text, /truncated|cut off/);
    assert.match(result.text, /may have been applied/);
  });

  it('쿼리와 본문을 그대로 넘긴다', async () => {
    const calls = [];
    const mcpClient = await connectWithFetch(async (url, options) => {
      calls.push({ url, options });
      return new Response(JSON.stringify({ item: { id: '1' } }), { status: 200 });
    });

    const result = await call(mcpClient, 'planka_request', {
      method: 'PATCH',
      path: '/api/cards/1',
      query: { a: 1 },
      body: { name: 'x' },
    });

    assert.deepEqual(result.data, { item: { id: '1' } });
    assert.equal(calls[0].url, 'http://planka:1337/api/cards/1?a=1');
    assert.equal(calls[0].options.body, JSON.stringify({ name: 'x' }));
  });
});
