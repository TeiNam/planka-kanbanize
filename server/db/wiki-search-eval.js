/**
 * 위키 의미 검색 품질 확인(자동 테스트가 아닌 재현용 스크립트). 실제 임베더와 vchord DB 가 필요하다.
 * 고정 자료(test/fixtures/wiki-search-ko.json)의 문서를 조각 내 임베딩하고, 질의마다 정답 문서가
 * 상위 3 안에 들고 관련도 자르기(utils/wiki-search-relevance)에서도 살아남는지 본다.
 * 관련 없는 질의(unrelatedQueries)는 자르기 뒤에 몇 개가 남는지 보여 준다. 앱 표는 건드리지 않고 임시 표에 vchordrq 색인을 만들어
 * JS 로 계산한 정확한 MaxSim 순위와 maxsim_refine 값별 DB 순위를 함께 보여 준다.
 *
 * 사용: WIKI_SEARCH_EMBEDDER_URL=http://embedder:8000 node db/wiki-search-eval.js
 */

/* eslint-disable no-console */

const initKnex = require('knex');
const _ = require('lodash');

const knexfile = require('./knexfile');
const fixture = require('../test/fixtures/wiki-search-ko.json');
const { splitIntoChunks } = require('../utils/wiki-chunks');
const { keepRelevant } = require('../utils/wiki-search-relevance');

const TOP_K = 3;
const REFINE_VALUES = [0, 50, 200];
const CANDIDATE_LIMIT = 100;
// Node fetch 는 응답 헤더를 300초까지만 기다린다. 느린 CPU(에뮬레이션)에서도 넘지 않게 나눠 보낸다
const BATCH_SIZE = 4;
const TIMEOUT_MS = 290 * 1000;

const embed = async (kind, texts) => {
  const response = await fetch(new URL('/embed', process.env.WIKI_SEARCH_EMBEDDER_URL), {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ kind, texts }),
    signal: AbortSignal.timeout(TIMEOUT_MS),
  });

  if (!response.ok) {
    throw new Error(`embedder status ${response.status}`);
  }

  return (await response.json()).embeddings;
};

const embedInBatches = async (kind, texts) => {
  const batches = _.chunk(texts, BATCH_SIZE);
  const results = [];

  // eslint-disable-next-line no-restricted-syntax
  for (const [i, batch] of batches.entries()) {
    // eslint-disable-next-line no-await-in-loop
    results.push(...(await embed(kind, batch)));
    console.log(`  ${kind} batch ${i + 1}/${batches.length}`);
  }

  return results;
};

const dot = (a, b) => a.reduce((sum, value, i) => sum + value * b[i], 0);

// 질의 토큰마다 문서 토큰과의 최대 내적을 더한다
const maxSim = (queryTokens, docTokens) =>
  queryTokens.reduce((sum, q) => sum + Math.max(...docTokens.map((d) => dot(q, d))), 0);

// 문서별 가장 가까운 조각의 { doc, distance }, 가까운 순
const scoreExact = (queryTokens, chunks) => {
  const bestByDoc = chunks.reduce((best, chunk) => {
    const score = maxSim(queryTokens, chunk.embeddings);
    return score > (best.get(chunk.doc) ?? -Infinity) ? new Map(best).set(chunk.doc, score) : best;
  }, new Map());

  return [...bestByDoc.entries()]
    .sort((a, b) => b[1] - a[1])
    .map(([doc, score]) => ({ doc, distance: -score }));
};

const keptDocs = (queryTokens, chunks) =>
  keepRelevant(scoreExact(queryTokens, chunks), queryTokens.length).map(({ doc }) => doc);

const toLiteral = (vectors) => `{${vectors.map((v) => `"[${v.join(',')}]"`).join(',')}}`;

const rankInDb = async (trx, queryTokens, refine) => {
  await trx.raw(`SET LOCAL vchordrq.maxsim_refine = ${refine}`);
  const { rows } = await trx.raw(
    'SELECT doc FROM eval_chunk ORDER BY embeddings @# ?::vector(128)[] LIMIT ?',
    [toLiteral(queryTokens), CANDIDATE_LIMIT],
  );

  return [...new Set(rows.map(({ doc }) => doc))];
};

const loadIntoTempTable = async (trx, chunks) => {
  await trx.raw(
    'CREATE TEMP TABLE eval_chunk (doc integer NOT NULL, embeddings vector(128)[] NOT NULL) ON COMMIT DROP',
  );
  await trx.raw('CREATE INDEX ON eval_chunk USING vchordrq (embeddings vector_maxsim_ops)');

  // eslint-disable-next-line no-restricted-syntax
  for (const chunk of chunks) {
    // eslint-disable-next-line no-await-in-loop
    await trx.raw('INSERT INTO eval_chunk (doc, embeddings) VALUES (?, ?::vector(128)[])', [
      chunk.doc,
      toLiteral(chunk.embeddings),
    ]);
  }
};

const hitAt = (ranking, expectedDoc) => {
  const position = ranking.indexOf(expectedDoc);
  return position >= 0 && position < TOP_K ? position + 1 : null;
};

const main = async () => {
  const pieces = fixture.documents.flatMap((document, doc) =>
    splitIntoChunks({ type: 'markdown', ...document }).map((chunk) => ({ ...chunk, doc })),
  );

  console.log(`${fixture.documents.length} documents, ${pieces.length} chunks; embedding...`);
  let startedAt = Date.now();
  const docEmbeddings = await embedInBatches(
    'document',
    pieces.map(({ embedText }) => embedText),
  );
  console.log(`documents embedded in ${Math.round((Date.now() - startedAt) / 1000)}s`);

  startedAt = Date.now();
  const queryEmbeddings = await embedInBatches(
    'query',
    fixture.queries.map(({ query }) => query),
  );
  const unrelatedEmbeddings = await embedInBatches('query', fixture.unrelatedQueries);
  console.log(`queries embedded in ${Math.round((Date.now() - startedAt) / 1000)}s`);

  const chunks = pieces.map((piece, i) => ({ doc: piece.doc, embeddings: docEmbeddings[i] }));
  const titles = fixture.documents.map(({ title }) => title);
  const knex = initKnex(knexfile);
  const misses = [];

  try {
    await knex.transaction(async (trx) => {
      await loadIntoTempTable(trx, chunks);

      // eslint-disable-next-line no-restricted-syntax
      for (const [i, { query, expected }] of fixture.queries.entries()) {
        const expectedDoc = titles.indexOf(expected);
        const exact = scoreExact(queryEmbeddings[i], chunks).map(({ doc }) => doc);
        const kept = keptDocs(queryEmbeddings[i], chunks);
        const byRefine = [];

        // eslint-disable-next-line no-restricted-syntax
        for (const refine of REFINE_VALUES) {
          // eslint-disable-next-line no-await-in-loop
          byRefine.push(hitAt(await rankInDb(trx, queryEmbeddings[i], refine), expectedDoc));
        }

        const exactHit = hitAt(exact, expectedDoc);
        const isKept = kept.includes(expectedDoc);

        if (!exactHit || !isKept) {
          misses.push(query);
        }

        console.log(
          `${exactHit && isKept ? 'OK  ' : 'MISS'} exact#${exactHit ?? '-'} kept${kept.length}${isKept ? '' : '(cut)'} ` +
            `${REFINE_VALUES.map((refine, j) => `refine${refine}#${byRefine[j] ?? '-'}`).join(' ')} ` +
            `| ${query} → ${titles[exact[0]]} / ${titles[exact[1]]} / ${titles[exact[2]]}`,
        );
      }
    });
  } finally {
    await knex.destroy();
  }

  fixture.unrelatedQueries.forEach((query, i) => {
    console.log(`unrelated kept${keptDocs(unrelatedEmbeddings[i], chunks).length} | ${query}`);
  });

  console.log(
    `${fixture.queries.length - misses.length}/${fixture.queries.length} in top ${TOP_K}`,
  );

  if (misses.length > 0) {
    throw new Error(`missed: ${misses.join(', ')}`);
  }
};

main().then(
  () => process.exit(0),
  (error) => {
    console.error(error.message);
    process.exit(1);
  },
);
