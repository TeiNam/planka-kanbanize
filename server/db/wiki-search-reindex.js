/**
 * 위키 의미 검색 재색인. 색인이 없거나 문서 판·임베딩 모델과 어긋난 문서만 다시 색인한다.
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

// 지금 임베더의 모델 이름(색인된 모델과 비교용)
const getCurrentModel = async () => {
  const { model } = await sails.helpers.wikiSearch.embed.with({ kind: 'query', texts: ['ping'] });

  return model;
};

const isStale = (page, indexed, currentModel) =>
  !indexed || indexed.pageVersion !== page.version || indexed.model !== currentModel;

const reindex = async (isAll) => {
  if (!(await sails.helpers.wikiSearch.isEnabled.with({ shouldRefresh: true }))) {
    throw new Error('WIKI_SEARCH_EMBEDDER_URL is not set');
  }

  const currentModel = await getCurrentModel();
  const indexedByPageId = await WikiPageChunk.qm.getIndexedVersions();
  const pages = await WikiPage.find({ omit: ['body'] }).sort('id');
  const targets = isAll
    ? pages
    : pages.filter((page) => isStale(page, indexedByPageId.get(page.id), currentModel));

  console.log(`model ${currentModel}: ${targets.length} of ${pages.length} pages to index`);

  let failedCount = 0;

  // 임베더가 요청을 하나씩 처리하므로 차례로 보낸다
  // eslint-disable-next-line no-restricted-syntax
  for (const [i, page] of targets.entries()) {
    try {
      // eslint-disable-next-line no-await-in-loop
      await sails.helpers.wikiSearch.syncPage.with({ wikiPageId: page.id });
      console.log(`[${i + 1}/${targets.length}] ${page.id} OK`);
    } catch (error) {
      failedCount += 1;
      console.log(`[${i + 1}/${targets.length}] ${page.id} FAIL ${error.code || error.message}`);
    }
  }

  return failedCount;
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
