// Planka REST 엔드포인트 목록. 서버의 routes.js 와 컨트롤러 @swagger 요약에서 시작할 때 만든다.
// routes.js 는 require('sails') 를 하므로 불러오지 않고 글자로 읽는다(서버 의존성이 없는 호스트에서도 동작).
// shortcut: 모노레포 안(../server)에서 실행하는 전제다. MCP 를 따로 배포하게 되면 swagger.json 을 받아 쓰도록 바꾼다.

import { readFileSync } from 'node:fs';
import { join } from 'node:path';

// 'METHOD /api/...': 'controller/action' — Prettier 가 값을 다음 줄로 넘긴 것도 잡는다
const ROUTE_REGEX = /'(GET|POST|PATCH|PUT|DELETE) (\/api\/[^']*)':\s*'([^']+)'/g;
const SUMMARY_REGEX = /^\s*\*\s+summary:\s*(.+?)\s*$/m;
const INTERNAL_PATH_PREFIX = '/api/_internal/';

// 요약은 컨트롤러 @swagger 블록의 첫 summary 줄. 파일이나 블록이 없으면 요약 없이 둔다.
const readSummary = (serverDir, action) => {
  let source;

  try {
    source = readFileSync(join(serverDir, 'api', 'controllers', `${action}.js`), 'utf8');
  } catch (error) {
    if (error.code === 'ENOENT') {
      return null;
    }

    throw error;
  }

  const match = SUMMARY_REGEX.exec(source);
  return match ? match[1] : null;
};

export const loadEndpointCatalog = (serverDir) => {
  const source = readFileSync(join(serverDir, 'config', 'routes.js'), 'utf8');

  return [...source.matchAll(ROUTE_REGEX)]
    .filter(([, , path]) => !path.startsWith(INTERNAL_PATH_PREFIX))
    .map(([, method, path, action]) => ({
      method,
      path,
      action,
      summary: readSummary(serverDir, action),
    }));
};

export const filterEndpoints = (catalog, query = '') => {
  const needle = query.trim().toLowerCase();

  if (!needle) {
    return catalog;
  }

  return catalog.filter(({ method, path, action, summary }) =>
    `${method} ${path} ${action} ${summary || ''}`.toLowerCase().includes(needle),
  );
};
