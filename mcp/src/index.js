#!/usr/bin/env node
// Planka MCP stdio 서버 진입점. 설정은 환경변수 PLANKA_URL(기본 http://localhost:1337), PLANKA_API_KEY(필수).
// stdout 은 MCP 프로토콜 전용이므로 안내·경고는 stderr 로만 쓴다. API 키와 주소 값은 어디에도 찍지 않는다.

import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

import { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import { StdioServerTransport } from '@modelcontextprotocol/sdk/server/stdio.js';

import { loadEndpointCatalog } from './endpoints.js';
import { createPlankaClient } from './planka-client.js';
import { registerTools } from './tools.js';

const DEFAULT_PLANKA_URL = 'http://localhost:1337';
const GITHUB_WAIT_MS = 15000;
const SERVER_DIR = fileURLToPath(new URL('../../server', import.meta.url));

const { version } = JSON.parse(readFileSync(new URL('../package.json', import.meta.url), 'utf8'));

const fail = (message) => {
  process.stderr.write(`planka-mcp: ${message}\n`);
  process.exit(1);
};

// *.localhost 는 /etc/hosts 가 다른 호스트로 돌릴 수 있어 로컬로 보지 않는다
const isLoopbackHost = (hostname) =>
  hostname === 'localhost' || hostname === '[::1]' || /^127\.\d+\.\d+\.\d+$/.test(hostname);

// 주소에 계정 정보가 들어 있을 수 있어 잘못돼도 값을 찍지 않는다
const parseBaseUrl = (value) => {
  let url;

  try {
    url = new URL(value);
  } catch {
    return fail('PLANKA_URL is not a valid URL');
  }

  if (!['http:', 'https:'].includes(url.protocol) || url.username || url.password) {
    return fail('PLANKA_URL must be an http(s) URL without credentials');
  }

  if (url.search || url.hash) {
    return fail('PLANKA_URL must not contain a query or fragment');
  }

  // 사설망 배포가 있어 막지는 않지만, 로컬이 아닌 곳에 http 로 보내면 API 키가 암호화 없이 네트워크를 지난다
  if (url.protocol === 'http:' && !isLoopbackHost(url.hostname)) {
    process.stderr.write(
      'planka-mcp: warning: PLANKA_URL uses http to a non-local host, so the API key is sent unencrypted; use https\n',
    );
  }

  // 빈 ? · # 는 검사를 통과하지만 href 에 남아 뒤에 붙는 /api/... 를 쿼리·조각으로 만든다
  return `${url.origin}${url.pathname}`;
};

const loadCatalog = () => {
  try {
    return loadEndpointCatalog(SERVER_DIR);
  } catch (error) {
    process.stderr.write(
      `planka-mcp: endpoint catalog unavailable (${error.code || error.message}); planka_list_endpoints will report an error\n`,
    );
    return null;
  }
};

const apiKey = process.env.PLANKA_API_KEY;

if (!apiKey) {
  fail('PLANKA_API_KEY is required (an admin creates one with POST /api/users/:id/api-key)');
}

const server = new McpServer({ name: 'planka', version });

registerTools(server, {
  client: createPlankaClient({
    baseUrl: parseBaseUrl(process.env.PLANKA_URL || DEFAULT_PLANKA_URL),
    apiKey,
  }),
  catalog: loadCatalog(),
  sleep: (ms) =>
    new Promise((resolve) => {
      setTimeout(resolve, ms);
    }),
  githubWaitMs: GITHUB_WAIT_MS,
});

await server.connect(new StdioServerTransport());
