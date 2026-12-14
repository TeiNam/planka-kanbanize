// 엔드포인트 목록 테스트 — 실제 레포의 routes.js 와 컨트롤러 @swagger 요약을 읽는다

import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { describe, it } from 'node:test';
import { fileURLToPath } from 'node:url';

import { filterEndpoints, loadEndpointCatalog } from '../src/endpoints.js';

const SERVER_DIR = fileURLToPath(new URL('../../server', import.meta.url));

describe('loadEndpointCatalog', () => {
  const catalog = loadEndpointCatalog(SERVER_DIR);

  it('카드 생성 엔드포인트를 컨트롤러 @swagger 요약과 함께 담는다', () => {
    const endpoint = catalog.find(
      ({ method, path }) => method === 'POST' && path === '/api/lists/:listId/cards',
    );

    assert.deepEqual(endpoint, {
      method: 'POST',
      path: '/api/lists/:listId/cards',
      action: 'cards/create',
      summary: 'Create card',
    });
  });

  it('GitHub 연결 엔드포인트도 담는다', () => {
    assert.ok(
      catalog.some(
        ({ method, path }) => method === 'POST' && path === '/api/boards/:id/github-link',
      ),
    );
  });

  it('내부용(_internal) 엔드포인트는 뺀다', () => {
    assert.ok(catalog.length > 0);
    assert.ok(catalog.every(({ path }) => !path.includes('/_internal/')));
  });

  it('줄바꿈된 것까지 routes.js 의 /api 라우트를 모두 읽는다', () => {
    const source = readFileSync(`${SERVER_DIR}/config/routes.js`, 'utf8');
    const declared = source.match(/'(GET|POST|PATCH|PUT|DELETE) \/api\/(?!_internal\/)/g);

    assert.equal(catalog.length, declared.length);
  });
});

describe('filterEndpoints', () => {
  const catalog = [
    {
      method: 'POST',
      path: '/api/lists/:listId/cards',
      action: 'cards/create',
      summary: 'Create card',
    },
    { method: 'GET', path: '/api/projects', action: 'projects/index', summary: 'Get projects' },
  ];

  it('대소문자 없이 메서드·경로·요약·action 에서 찾는다', () => {
    assert.deepEqual(filterEndpoints(catalog, 'CREATE CARD'), [catalog[0]]);
    assert.deepEqual(filterEndpoints(catalog, 'projects/index'), [catalog[1]]);
    assert.deepEqual(filterEndpoints(catalog, 'get /api/proj'), [catalog[1]]);
  });

  it('검색어가 없으면 전부 돌려준다', () => {
    assert.deepEqual(filterEndpoints(catalog), catalog);
    assert.deepEqual(filterEndpoints(catalog, '  '), catalog);
  });
});
