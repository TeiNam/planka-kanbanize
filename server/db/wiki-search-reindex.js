/**
 * 위키 의미 검색 재색인(helpers/wiki-search/sync-stale). 서버도 10분마다 같은 일을 하지만,
 * 모델을 바꾼 직후처럼 바로 맞추고 진행을 보고 싶을 때 쓴다.
 * --all: 모든 문서를 다시 맞춘다(조각 규칙이 바뀐 뒤 등. 바뀌지 않은 조각은 기존 벡터를 그대로 쓴다).
 * vchord 로 DB 이미지를 바꾼 뒤라면 wiki_page_chunk 표도 여기서 만든다.
 *
 * 사용: npm run wiki-search:reindex [-- --all]
 */

/* eslint-disable no-console */

const initKnex = require('knex');
const sails = require('sails');
const rc = require('sails/accessible/rc');

const knexfile = require('./knexfile');
const { ensureSchema } = require('./wiki-search-schema');

const loadSails = () =>
  new Promise((resolve, reject) => {
    sails.load({ ...rc('sails'), log: { level: 'warn' } }, (error) =>
      error ? reject(error) : resolve(),
    );
  });

const prepareSchema = async () => {
  const knex = initKnex(knexfile);

  try {
    return await ensureSchema(knex);
  } finally {
    await knex.destroy();
  }
};

const reindex = async (isAll) => {
  if (!(await sails.helpers.wikiSearch.isEnabled.with({ shouldRefresh: true }))) {
    throw new Error('WIKI_SEARCH_EMBEDDER_URL is not set');
  }

  const summary = await sails.helpers.wikiSearch.syncStale.with({
    isAll,
    onResult: ({ index, wikiPageId, status, error }) => {
      const detail = error ? ` ${error.code || error.message}` : '';
      console.log(`[${index + 1}] ${wikiPageId} ${status.toUpperCase()}${detail}`);
    },
  });

  console.log(
    `model ${summary.model}: ${summary.targetCount} of ${summary.pageCount} pages indexed, ` +
      `${summary.failedCount} failed`,
  );

  return summary.failedCount;
};

const main = async () => {
  const isAll = process.argv.includes('--all');

  if (!(await prepareSchema())) {
    throw new Error('vchord extension is not available in this PostgreSQL');
  }

  await loadSails();

  try {
    const failedCount = await reindex(isAll);

    if (failedCount > 0) {
      throw new Error(`${failedCount} pages failed`);
    }
  } finally {
    await new Promise((resolve) => {
      sails.lower(resolve);
    });
  }
};

main().then(
  () => process.exit(0),
  (error) => {
    console.error(error.message);
    process.exit(1);
  },
);
