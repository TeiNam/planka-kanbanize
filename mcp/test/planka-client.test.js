// Planka REST 클라이언트 테스트 — 가짜 fetch 로 요청 모양과 오류 처리를 확인한다

import assert from 'node:assert/strict';
import http from 'node:http';
import { describe, it } from 'node:test';

import { PlankaApiError, assertSafePath, createPlankaClient } from '../src/planka-client.js';

const API_KEY = 'abcd1234_secretsecretsecretsecretsecretse';

const jsonResponse = (status, data) =>
  new Response(data === undefined ? '' : JSON.stringify(data), {
    status,
    headers: { 'Content-Type': 'application/json' },
  });

const listen = (handler) =>
  new Promise((resolve) => {
    const server = http.createServer(handler);
    server.listen(0, '127.0.0.1', () => resolve(server));
  });

const urlOf = (server) => `http://127.0.0.1:${server.address().port}`;

const createRecorder = (response) => {
  const calls = [];
  const fetchImpl = async (url, options) => {
    calls.push({ url, options });
    return typeof response === 'function' ? response() : response;
  };

  return { calls, fetchImpl };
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

describe('createPlankaClient', () => {
  it('API 키·Accept 헤더와 JSON 본문을 보내고 응답 JSON 을 돌려준다', async () => {
    const { calls, fetchImpl } = createRecorder(jsonResponse(200, { item: { id: '1' } }));
    const client = createPlankaClient({
      baseUrl: 'http://planka:1337',
      apiKey: API_KEY,
      fetchImpl,
    });

    const result = await client.request('post', '/api/lists/1/cards', { body: { name: 'A' } });

    assert.deepEqual(result, { item: { id: '1' } });
    assert.equal(calls[0].url, 'http://planka:1337/api/lists/1/cards');
    assert.equal(calls[0].options.method, 'POST');
    assert.equal(calls[0].options.headers['X-Api-Key'], API_KEY);
    assert.equal(calls[0].options.headers.Accept, 'application/json');
    assert.equal(calls[0].options.headers['Content-Type'], 'application/json');
    assert.equal(calls[0].options.body, JSON.stringify({ name: 'A' }));
  });

  it('본문이 없으면 Content-Type 과 body 를 보내지 않는다', async () => {
    const { calls, fetchImpl } = createRecorder(jsonResponse(200, { items: [] }));
    const client = createPlankaClient({
      baseUrl: 'http://planka:1337',
      apiKey: API_KEY,
      fetchImpl,
    });

    await client.request('GET', '/api/projects');

    assert.equal(calls[0].options.headers['Content-Type'], undefined);
    assert.equal(calls[0].options.body, undefined);
  });

  it('쿼리는 비어 있는 값을 빼고 배열은 쉼표로 잇는다', async () => {
    const { calls, fetchImpl } = createRecorder(jsonResponse(200, {}));
    const client = createPlankaClient({
      baseUrl: 'http://planka:1337',
      apiKey: API_KEY,
      fetchImpl,
    });

    await client.request('GET', '/api/users', {
      query: { a: 1, b: undefined, c: null, ids: ['1', '2'] },
    });

    assert.equal(calls[0].url, 'http://planka:1337/api/users?a=1&ids=1%2C2');
  });

  it('하위 경로에 배포된 Planka 주소를 유지한다', async () => {
    const { calls, fetchImpl } = createRecorder(jsonResponse(200, {}));
    const client = createPlankaClient({
      baseUrl: 'https://example.com/planka/',
      apiKey: API_KEY,
      fetchImpl,
    });

    await client.request('GET', '/api/projects');

    assert.equal(calls[0].url, 'https://example.com/planka/api/projects');
  });

  it('빈 응답 본문(204 등)은 빈 객체로 돌려준다', async () => {
    const { fetchImpl } = createRecorder(new Response(null, { status: 204 }));
    const client = createPlankaClient({
      baseUrl: 'http://planka:1337',
      apiKey: API_KEY,
      fetchImpl,
    });

    assert.deepEqual(await client.request('DELETE', '/api/cards/1'), {});
  });

  it('JSON 이 아닌 성공 본문(웹 페이지 등)은 Planka API 응답이 아니라고 알린다', async () => {
    // PLANKA_URL 을 프런트엔드나 다른 서버로 잘못 주면 200 HTML 이 온다
    const { fetchImpl } = createRecorder(
      new Response('<!doctype html><html></html>', {
        status: 200,
        headers: { 'Content-Type': 'text/html' },
      }),
    );
    const client = createPlankaClient({
      baseUrl: 'http://planka:1337',
      apiKey: API_KEY,
      fetchImpl,
    });

    await assert.rejects(client.request('GET', '/api/projects'), (error) => {
      assert.match(error.message, /not a Planka API response/);
      assert.match(error.message, /PLANKA_URL/);
      return true;
    });
  });

  it('쓰기 요청이 성공 상태를 받았는데 본문이 JSON 이 아니면(잘린 응답 등) 반영됐을 수 있다고 알린다', async () => {
    const respondWith = (text) =>
      createPlankaClient({
        baseUrl: 'http://planka:1337',
        apiKey: API_KEY,
        fetchImpl: async () =>
          new Response(text, { status: 201, headers: { 'Content-Type': 'application/json' } }),
      });

    await assert.rejects(
      respondWith('{"item":').request('POST', '/api/lists/1/cards', { body: { name: 'A' } }),
      (error) => {
        assert.match(error.message, /not a Planka API response/);
        assert.match(error.message, /may have been applied/);
        return true;
      },
    );
    await assert.rejects(respondWith('<html>').request('GET', '/api/projects'), (error) => {
      assert.doesNotMatch(error.message, /may have been applied/);
      return true;
    });
  });

  it('성공 응답의 falsy JSON(false·0)을 빈 객체로 바꾸지 않는다', async () => {
    const clientFor = (value) =>
      createPlankaClient({
        baseUrl: 'http://planka:1337',
        apiKey: API_KEY,
        fetchImpl: createRecorder(jsonResponse(200, value)).fetchImpl,
      });

    assert.equal(await clientFor(false).request('GET', '/api/x'), false);
    assert.equal(await clientFor(0).request('GET', '/api/x'), 0);
  });

  it('본문을 읽다 끊겨도 받은 HTTP 상태를 담아 알린다', async () => {
    const fetchImpl = async () => ({
      ok: false,
      status: 503,
      text: async () => {
        throw new TypeError(`terminated ${API_KEY}`, {
          cause: Object.assign(new Error('other side closed'), { code: 'ECONNRESET' }),
        });
      },
    });
    const client = createPlankaClient({
      baseUrl: 'http://planka:1337',
      apiKey: API_KEY,
      fetchImpl,
    });

    await assert.rejects(client.request('GET', '/api/projects'), (error) => {
      assert.ok(error instanceof PlankaApiError);
      assert.equal(error.status, 503);
      assert.match(error.message, /503/);
      assert.match(error.message, /ECONNRESET/);
      assert.ok(!error.message.includes(API_KEY));
      return true;
    });
  });

  it('2xx 응답의 본문을 못 읽으면 서버에서 이미 처리됐을 수 있다고 알린다', async () => {
    // 카드 생성 POST 가 서버에서는 끝났는데 오류만 보고 다시 보내면 카드가 겹친다
    const fetchImpl = async () => ({
      ok: true,
      status: 201,
      text: async () => {
        throw new TypeError('terminated', {
          cause: Object.assign(new Error('other side closed'), { code: 'ECONNRESET' }),
        });
      },
    });
    const client = createPlankaClient({
      baseUrl: 'http://planka:1337',
      apiKey: API_KEY,
      fetchImpl,
    });

    await assert.rejects(
      client.request('POST', '/api/lists/1/cards', { body: { name: 'A' } }),
      (error) => {
        assert.equal(error.status, 201);
        assert.match(error.message, /may have been applied/);
        return true;
      },
    );
  });

  it('쓰기 요청이 5xx 를 받고 본문을 읽다 끊겨도 반영됐을 수 있다고 알린다', async () => {
    // 게이트웨이가 504 헤더를 보낸 뒤 연결이 끊겼다(서버에서는 카드가 만들어졌을 수 있다)
    const fetchImpl = async () => ({
      ok: false,
      status: 504,
      text: async () => {
        throw new TypeError('terminated', {
          cause: Object.assign(new Error('other side closed'), { code: 'ECONNRESET' }),
        });
      },
    });
    const client = createPlankaClient({
      baseUrl: 'http://planka:1337',
      apiKey: API_KEY,
      fetchImpl,
    });

    await assert.rejects(
      client.request('POST', '/api/lists/1/cards', { body: { name: 'A' } }),
      (error) => {
        assert.equal(error.status, 504);
        assert.match(error.message, /may have been applied/);
        return true;
      },
    );
  });

  it('GET 에 본문을 주면 요청 전에 query 를 쓰라고 거부한다', async () => {
    const { calls, fetchImpl } = createRecorder(jsonResponse(200, {}));
    const client = createPlankaClient({
      baseUrl: 'http://planka:1337',
      apiKey: API_KEY,
      fetchImpl,
    });

    await assert.rejects(client.request('GET', '/api/projects', { body: {} }), /query/);
    assert.equal(calls.length, 0);
  });

  it('응답에 API 키가 되돌아오면 성공·오류 모두 가린다', async () => {
    // 요청 헤더를 그대로 되돌려주는 진단용 프록시·게이트웨이
    const echo = { headers: { 'x-api-key': API_KEY } };
    const success = createPlankaClient({
      baseUrl: 'http://planka:1337',
      apiKey: API_KEY,
      fetchImpl: createRecorder(jsonResponse(200, echo)).fetchImpl,
    });
    const failure = createPlankaClient({
      baseUrl: 'http://planka:1337',
      apiKey: API_KEY,
      fetchImpl: createRecorder(jsonResponse(400, { message: `bad key ${API_KEY}` })).fetchImpl,
    });

    const result = await success.request('GET', '/api/projects');

    assert.ok(!JSON.stringify(result).includes(API_KEY));
    assert.match(JSON.stringify(result), /\[REDACTED\]/);
    await assert.rejects(failure.request('GET', '/api/projects'), (error) => {
      assert.ok(!error.message.includes(API_KEY));
      return true;
    });
  });

  it('JSON 이스케이프(\\u005f 등)로 바뀌어 돌아온 API 키도 파싱한 뒤 가린다', async () => {
    // 원문 치환은 이스케이프된 키를 못 찾고, JSON 파싱이 키를 되살린다
    const escapedKey = API_KEY.replace('_', '\\u005f');
    const rawResponse = (status, json) =>
      new Response(json, { status, headers: { 'Content-Type': 'application/json' } });
    const success = createPlankaClient({
      baseUrl: 'http://planka:1337',
      apiKey: API_KEY,
      fetchImpl: async () => rawResponse(200, `{"echo":"${escapedKey}","${escapedKey}":1}`),
    });
    const failure = createPlankaClient({
      baseUrl: 'http://planka:1337',
      apiKey: API_KEY,
      fetchImpl: async () => rawResponse(502, `{"message":"bad key ${escapedKey}"}`),
    });

    const result = await success.request('GET', '/api/projects');

    assert.ok(!JSON.stringify(result).includes(API_KEY));
    assert.match(JSON.stringify(result), /\[REDACTED\]/);
    await assert.rejects(failure.request('GET', '/api/projects'), (error) => {
      assert.ok(!error.message.includes(API_KEY));
      assert.match(error.message, /\[REDACTED\]/);
      return true;
    });
  });

  it('쓰기 요청이 응답 전에 끊기면(타임아웃 등) 이미 처리됐을 수 있다고 알리고, 연결도 못 했으면 알리지 않는다', async () => {
    const failWith = (error) =>
      createPlankaClient({
        baseUrl: 'http://planka:1337',
        apiKey: API_KEY,
        fetchImpl: async () => {
          throw error;
        },
      });
    const timeout = Object.assign(new Error('The operation was aborted due to timeout'), {
      name: 'TimeoutError',
    });
    const refused = new TypeError('fetch failed', {
      cause: Object.assign(new Error('connect ECONNREFUSED'), { code: 'ECONNREFUSED' }),
    });
    const createCard = (client) =>
      client.request('POST', '/api/lists/1/cards', { body: { name: 'A' } });

    await assert.rejects(createCard(failWith(timeout)), /may have been applied/);
    await assert.rejects(failWith(timeout).request('GET', '/api/projects'), (error) => {
      assert.doesNotMatch(error.message, /may have been applied/);
      return true;
    });
    await assert.rejects(createCard(failWith(refused)), (error) => {
      assert.match(error.message, /ECONNREFUSED/);
      assert.doesNotMatch(error.message, /may have been applied/);
      return true;
    });
  });

  it('쓰기 요청이 5xx 를 받으면(게이트웨이 시간 초과 등) 처리됐을 수 있다고 알리고, 읽기·4xx 는 알리지 않는다', async () => {
    const respondWith = (status) =>
      createPlankaClient({
        baseUrl: 'http://planka:1337',
        apiKey: API_KEY,
        fetchImpl: async () => jsonResponse(status, { code: 'E', message: 'Upstream failed' }),
      });
    const createCard = (client) =>
      client.request('POST', '/api/lists/1/cards', { body: { name: 'A' } });

    await assert.rejects(createCard(respondWith(504)), (error) => {
      assert.equal(error.status, 504);
      // 메시지가 길어 결과가 잘려도 남도록 안내가 앞에 온다
      assert.match(error.message, /^The request may have been applied; check before retrying\. Upstream failed/);
      return true;
    });
    await assert.rejects(createCard(respondWith(500)), /may have been applied/);
    await assert.rejects(respondWith(504).request('GET', '/api/projects'), (error) => {
      assert.doesNotMatch(error.message, /may have been applied/);
      return true;
    });
    await assert.rejects(createCard(respondWith(422)), (error) => {
      assert.doesNotMatch(error.message, /may have been applied/);
      return true;
    });
  });

  it('읽지 못할 만큼 깊은 응답: 반영됐을 수 있다는 안내는 쓰기 2xx 에만 붙는다(읽기·거절된 쓰기에는 없음)', async (t) => {
    const depth = 20000;
    // 숫자 키가 있으면 Node 25 이후도 빠른 직렬화를 쓰지 않아 이 분기를 탄다
    const text = `{"1":${'['.repeat(depth)}${']'.repeat(depth)}}`;

    if (canStringify(text)) {
      t.skip('this Node serializes the value');
      return;
    }

    const requestWith = (status, method) =>
      createPlankaClient({
        baseUrl: 'http://planka:1337',
        apiKey: API_KEY,
        fetchImpl: async () =>
          new Response(text, { status, headers: { 'Content-Type': 'application/json' } }),
      }).request(method, '/api/cards/1', method === 'GET' ? {} : { body: { name: 'A' } });
    const hintOf = async (status, method) => {
      const error = await requestWith(status, method).then(
        () => assert.fail('expected an error'),
        (rejected) => rejected,
      );
      assert.match(error.message, /nested too deeply/);
      return /may have been applied/.test(error.message);
    };

    assert.equal(await hintOf(200, 'GET'), false);
    assert.equal(await hintOf(400, 'POST'), false);
    assert.equal(await hintOf(201, 'POST'), true);
  });

  it('아주 깊이 중첩된 응답도 키를 드러내지 않는다(이 Node 가 직렬화하지 못하면 쓰기는 반영됐을 수 있다고 알린다)', async () => {
    const depth = 20000;
    const text = `{"echo":"${API_KEY}","deep":${'['.repeat(depth)}${']'.repeat(depth)}}`;
    const client = createPlankaClient({
      baseUrl: 'http://planka:1337',
      apiKey: API_KEY,
      fetchImpl: async () =>
        new Response(text, { status: 200, headers: { 'Content-Type': 'application/json' } }),
    });

    const request = client.request('POST', '/api/lists/1/cards', { body: { name: 'A' } });

    if (canStringify(text)) {
      const result = await request;
      assert.equal(result.echo, '[REDACTED]');
      assert.ok(Array.isArray(result.deep));
      return;
    }

    await assert.rejects(request, (error) => {
      assert.match(error.message, /nested too deeply/);
      assert.match(error.message, /may have been applied/);
      assert.ok(!error.message.includes(API_KEY));
      return true;
    });
  });

  it('호출한 쪽 신호로 진행 중인 요청을 끊을 수 있다(제한 시간과 함께 건다)', async () => {
    const controller = new AbortController();
    let sentSignal;
    const client = createPlankaClient({
      baseUrl: 'http://planka:1337',
      apiKey: API_KEY,
      fetchImpl: async (url, options) => {
        sentSignal = options.signal;
        return jsonResponse(200, {});
      },
    });

    await client.request('GET', '/api/projects', { signal: controller.signal });

    assert.equal(sentSignal.aborted, false);
    controller.abort();
    assert.equal(sentSignal.aborted, true);
  });

  it('4xx 는 서버의 code·message·problems 를 담은 PlankaApiError', async () => {
    const { fetchImpl } = createRecorder(
      jsonResponse(400, {
        code: 'E_MISSING_OR_INVALID_PARAMS',
        message: 'Missing params',
        problems: ['"name" is required'],
      }),
    );
    const client = createPlankaClient({
      baseUrl: 'http://planka:1337',
      apiKey: API_KEY,
      fetchImpl,
    });

    await assert.rejects(client.request('POST', '/api/lists/1/cards', { body: {} }), (error) => {
      assert.ok(error instanceof PlankaApiError);
      assert.equal(error.status, 400);
      assert.equal(error.code, 'E_MISSING_OR_INVALID_PARAMS');
      assert.equal(error.message, 'Missing params');
      assert.deepEqual(error.problems, ['"name" is required']);
      return true;
    });
  });

  it('JSON 이 아닌 오류 본문이면 상태 코드로 메시지를 만든다', async () => {
    const { fetchImpl } = createRecorder(new Response('<html>Bad Gateway</html>', { status: 502 }));
    const client = createPlankaClient({
      baseUrl: 'http://planka:1337',
      apiKey: API_KEY,
      fetchImpl,
    });

    await assert.rejects(client.request('GET', '/api/projects'), (error) => {
      assert.ok(error instanceof PlankaApiError);
      assert.equal(error.status, 502);
      assert.match(error.message, /GET \/api\/projects failed: 502/);
      return true;
    });
  });

  it('연결 실패 오류에 API 키가 섞이지 않는다', async () => {
    const fetchImpl = async () => {
      throw new TypeError(`fetch failed with header ${API_KEY}`, {
        cause: Object.assign(new Error('connect ECONNREFUSED'), { code: 'ECONNREFUSED' }),
      });
    };
    const client = createPlankaClient({
      baseUrl: 'http://planka:1337',
      apiKey: API_KEY,
      fetchImpl,
    });

    await assert.rejects(client.request('GET', '/api/projects'), (error) => {
      assert.ok(!error.message.includes(API_KEY));
      assert.ok(!String(error.stack).includes(API_KEY));
      assert.match(error.message, /ECONNREFUSED/);
      return true;
    });
  });

  it('허용하지 않는 메서드는 요청 전에 거부한다', async () => {
    const { calls, fetchImpl } = createRecorder(jsonResponse(200, {}));
    const client = createPlankaClient({
      baseUrl: 'http://planka:1337',
      apiKey: API_KEY,
      fetchImpl,
    });

    await assert.rejects(client.request('TRACE', '/api/projects'), /Invalid method/);
    assert.equal(calls.length, 0);
  });

  it('위험한 경로는 요청 전에 거부한다', async () => {
    const { calls, fetchImpl } = createRecorder(jsonResponse(200, {}));
    const client = createPlankaClient({
      baseUrl: 'http://planka:1337',
      apiKey: API_KEY,
      fetchImpl,
    });

    await assert.rejects(client.request('GET', '//evil.com/api/x'), /Invalid path/);
    assert.equal(calls.length, 0);
  });

  it('리다이렉트를 따라가지 않아 다른 출처로 API 키가 가지 않는다', async () => {
    // 실제 fetch: 다른 포트 = 다른 출처. fetch 는 출처가 바뀌어도 X-Api-Key 를 그대로 보낸다
    const seenKeys = [];
    const other = await listen((req, res) => {
      seenKeys.push(req.headers['x-api-key']);
      res.writeHead(200, { 'Content-Type': 'application/json' }).end('{}');
    });
    const planka = await listen((req, res) => {
      res.writeHead(302, { Location: `${urlOf(other)}${req.url}` }).end();
    });

    try {
      const client = createPlankaClient({ baseUrl: urlOf(planka), apiKey: API_KEY });

      await assert.rejects(client.request('GET', '/api/projects'), { status: 302 });
      assert.deepEqual(seenKeys, []);
    } finally {
      [planka, other].forEach((server) => {
        server.closeAllConnections();
        server.close();
      });
    }
  });
});

describe('assertSafePath', () => {
  it('/api/ 로 시작하는 일반 경로는 통과한다', () => {
    assert.doesNotThrow(() => assertSafePath('/api/boards/1929955532794233861'));
    assert.doesNotThrow(() => assertSafePath('/api/cards/1/card-labels'));
  });

  for (const path of [
    '/api/../config',
    '/api/boards/1/../../x',
    '//evil.com/api/x',
    '/api//x',
    'https://evil.com/api/x',
    'api/projects',
    '/projects',
    '/api/x?y=1',
    '/api/x#y',
    '/api\\x',
    '/api/x\ny',
    '/api/%2e%2e/config',
    '/api/%2E%2E/x',
    '/api/./x',
    '/api/x%',
    // URL 파서가 끝 공백을 지운 뒤 '..' 를 풀어 /api/ 밖(배포 루트)으로 나간다
    '/api/.. ',
    // 인코딩된 구분자는 경로를 푸는 프록시에서 상위 경로가 된다
    '/api/cards/%2F..',
    '/api/cards/%5c..',
    '',
    undefined,
  ]) {
    it(`거부: ${JSON.stringify(path)}`, () => {
      assert.throws(() => assertSafePath(path), /Invalid path/);
    });
  }
});
