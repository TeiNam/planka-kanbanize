// stdio 진입점 테스트 — 실제 프로세스를 띄워 환경변수 검증과 가짜 Planka 서버 상대의 도구 호출을 확인한다

import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { createServer } from 'node:http';
import { after, before, describe, it } from 'node:test';
import { fileURLToPath } from 'node:url';

import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { StdioClientTransport } from '@modelcontextprotocol/sdk/client/stdio.js';

const ENTRY = fileURLToPath(new URL('../src/index.js', import.meta.url));
const API_KEY = 'abcd1234_secretsecretsecretsecretsecretse';

const run = (env) =>
  spawnSync(process.execPath, [ENTRY], {
    env: { PATH: process.env.PATH, ...env },
    encoding: 'utf8',
    timeout: 10000,
  });

describe('src/index.js', () => {
  it('PLANKA_API_KEY 가 없으면 안내하고 종료 코드 1', () => {
    const { status, stderr } = run({});

    assert.equal(status, 1);
    assert.match(stderr, /PLANKA_API_KEY is required/);
  });

  it('PLANKA_URL 이 http(s) 주소가 아니면 값을 찍지 않고 종료 코드 1', () => {
    const { status, stderr } = run({
      PLANKA_API_KEY: API_KEY,
      PLANKA_URL: 'ftp://user:pass@example.com',
    });

    assert.equal(status, 1);
    assert.match(stderr, /PLANKA_URL/);
    assert.ok(!stderr.includes('pass@'));
  });

  it('PLANKA_URL 이 원격 http 면 키가 암호화 없이 간다고 경고하고(주소는 찍지 않음), 로컬 http 는 경고하지 않는다', () => {
    const remote = run({ PLANKA_API_KEY: API_KEY, PLANKA_URL: 'http://planka.example.com' });
    // *.localhost 는 /etc/hosts 가 다른 호스트로 돌릴 수 있어 로컬로 보지 않는다
    const hostsMapped = run({ PLANKA_API_KEY: API_KEY, PLANKA_URL: 'http://planka.localhost' });
    const local = ['http://localhost:1337', 'http://127.0.0.1:1337', 'http://[::1]:1337'].map(
      (url) => run({ PLANKA_API_KEY: API_KEY, PLANKA_URL: url }),
    );

    assert.match(remote.stderr, /unencrypted/);
    assert.ok(!remote.stderr.includes('planka.example.com'));
    assert.match(hostsMapped.stderr, /unencrypted/);
    local.forEach(({ stderr }) => assert.doesNotMatch(stderr, /unencrypted/));
  });

  describe('가짜 Planka 서버 상대', () => {
    let httpServer;
    let baseUrl;
    const requests = [];

    before(async () => {
      httpServer = createServer((req, res) => {
        requests.push({ method: req.method, url: req.url, apiKey: req.headers['x-api-key'] });
        res.setHeader('Content-Type', 'application/json');
        res.end(JSON.stringify({ items: [{ id: 'p1', name: 'P' }], included: { boards: [] } }));
      });
      await new Promise((resolve) => {
        httpServer.listen(0, '127.0.0.1', resolve);
      });
      baseUrl = `http://127.0.0.1:${httpServer.address().port}`;
    });

    after(() => {
      httpServer.close();
    });

    it('stdio 로 도구 목록을 주고 API 키를 헤더로 보내 Planka 를 부른다', async () => {
      const client = new Client({ name: 'test-client', version: '0.0.0' });
      await client.connect(
        new StdioClientTransport({
          command: process.execPath,
          args: [ENTRY],
          env: { PATH: process.env.PATH, PLANKA_URL: baseUrl, PLANKA_API_KEY: API_KEY },
          stderr: 'pipe',
        }),
      );

      try {
        const { tools } = await client.listTools();
        const result = await client.callTool({ name: 'planka_list_projects', arguments: {} });
        const endpoints = await client.callTool({
          name: 'planka_list_endpoints',
          arguments: { query: 'POST /api/lists/:listId/cards' },
        });

        assert.equal(tools.length, 7);
        assert.deepEqual(JSON.parse(result.content[0].text), {
          projects: [{ id: 'p1', name: 'P', boards: [] }],
        });
        assert.match(endpoints.content[0].text, /Create card/);
        assert.deepEqual(requests.at(-1), { method: 'GET', url: '/api/projects', apiKey: API_KEY });
      } finally {
        await client.close();
      }
    });

    it('PLANKA_URL 끝의 빈 # 은 버리고 /api 경로로 부른다', async () => {
      // 빈 # 이 남으면 /api/... 가 조각으로 붙어 fetch 가 배포 루트(/)를 부른다
      const client = new Client({ name: 'test-client', version: '0.0.0' });
      await client.connect(
        new StdioClientTransport({
          command: process.execPath,
          args: [ENTRY],
          env: { PATH: process.env.PATH, PLANKA_URL: `${baseUrl}/#`, PLANKA_API_KEY: API_KEY },
          stderr: 'pipe',
        }),
      );

      try {
        await client.callTool({ name: 'planka_list_projects', arguments: {} });

        assert.equal(requests.at(-1).url, '/api/projects');
      } finally {
        await client.close();
      }
    });
  });
});
