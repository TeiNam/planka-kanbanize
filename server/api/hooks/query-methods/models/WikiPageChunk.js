/*!
 * Copyright (c) 2024 PLANKA Software GmbH
 * Licensed under the Fair Use License: https://github.com/plankanban/planka/blob/master/LICENSE.md
 */

/* Query methods */

// 벡터 배열을 vector[] 리터럴로: '{"[0.1,0.2]","[0.3,0.4]"}' (숫자 검증은 임베더 응답을 받을 때 한다)
const toVectorArrayLiteral = (vectors) =>
  `{${vectors.map((vector) => `"[${vector.join(',')}]"`).join(',')}}`;

const VERSION_CHANGED = 'versionChanged';

// 조각의 해시만(벡터는 무거워 읽지 않는다)
const getHashesByWikiPageId = async (wikiPageId) => {
  const { rows } = await sails.sendNativeQuery(
    'SELECT chunk_index, content_hash, model FROM wiki_page_chunk WHERE wiki_page_id = $1',
    [wikiPageId],
  );

  return rows.map((row) => ({
    chunkIndex: row.chunk_index,
    contentHash: row.content_hash,
    model: row.model,
  }));
};

// 재색인용: 문서별로 색인된 판과 모델
const getIndexedVersions = async () => {
  const { rows } = await sails.sendNativeQuery(
    'SELECT wiki_page_id, min(page_version) AS page_version, min(model) AS model, max(model) AS max_model ' +
      'FROM wiki_page_chunk GROUP BY wiki_page_id',
  );

  return new Map(
    rows.map((row) => [
      row.wiki_page_id,
      { pageVersion: row.page_version, model: row.model === row.max_model ? row.model : null },
    ]),
  );
};

const insertChunk = (db, page, chunk) => {
  const columns =
    '(wiki_page_id, project_id, page_version, chunk_index, heading, content, content_hash, model, embeddings, created_at, updated_at)';
  const values = [
    page.wikiPageId,
    page.projectId,
    page.pageVersion,
    chunk.chunkIndex,
    chunk.heading,
    chunk.content,
    chunk.contentHash,
    page.model,
  ];

  if (chunk.embeddings) {
    return sails
      .sendNativeQuery(
        `INSERT INTO wiki_page_chunk ${columns} VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9::vector(128)[], now(), now())`,
        [...values, toVectorArrayLiteral(chunk.embeddings)],
      )
      .usingConnection(db);
  }

  // 같은 해시·모델의 옛 조각(아래에서 음수 번호로 옮겨 둔 것)의 벡터를 그대로 쓴다
  return sails
    .sendNativeQuery(
      `INSERT INTO wiki_page_chunk ${columns} ` +
        'SELECT $1, $2, $3, $4, $5, $6, $7, $8, embeddings, now(), now() FROM wiki_page_chunk ' +
        'WHERE wiki_page_id = $1 AND content_hash = $7 AND model = $8 AND chunk_index < 0 LIMIT 1',
      values,
    )
    .usingConnection(db);
};

/**
 * 문서의 조각을 통째로 바꾼다. 그사이 문서 판이 바뀌었으면 쓰지 않고 false.
 * chunks[i].embeddings 가 없으면 같은 해시의 기존 벡터를 다시 쓴다(없으면 false).
 */
const replaceForPage = async ({ wikiPageId, projectId, pageVersion, model, chunks }) => {
  const page = { wikiPageId, projectId, pageVersion, model };

  try {
    await sails.getDatastore().transaction(async (db) => {
      // 문서 행을 잠가 저장과 직렬화한다
      const { rows } = await sails
        .sendNativeQuery('SELECT version FROM wiki_page WHERE id = $1 FOR UPDATE', [wikiPageId])
        .usingConnection(db);

      if (rows.length === 0 || rows[0].version !== pageVersion) {
        throw VERSION_CHANGED;
      }

      await sails
        .sendNativeQuery(
          'UPDATE wiki_page_chunk SET chunk_index = -1 - chunk_index WHERE wiki_page_id = $1',
          [wikiPageId],
        )
        .usingConnection(db);

      // eslint-disable-next-line no-restricted-syntax
      for (const chunk of chunks) {
        // eslint-disable-next-line no-await-in-loop
        const { rowCount } = await insertChunk(db, page, chunk);

        if (rowCount === 0) {
          throw VERSION_CHANGED;
        }
      }

      await sails
        .sendNativeQuery(
          'DELETE FROM wiki_page_chunk WHERE wiki_page_id = $1 AND chunk_index < 0',
          [wikiPageId],
        )
        .usingConnection(db);
    });
  } catch (error) {
    // sails transaction 은 던진 값을 Envelope 로 감싸 raw 에 담는다
    if (error === VERSION_CHANGED || error.raw === VERSION_CHANGED) {
      return false;
    }

    throw error;
  }

  return true;
};

/**
 * 한 프로젝트 안에서 질의와 가까운 조각들(distance = -MaxSim, 작을수록 가깝다).
 * project_id 거르기는 vchordrq.prefilter 로 색인 탐색 중에 한다.
 */
// wikiPageIds: 검색해도 되는 문서들(보관 문서 제외). 보관 조각이 후보 한도를 채우지 않도록 SQL 에서 거른다
const searchInProject = async ({
  projectId,
  wikiPageIds,
  model,
  queryEmbeddings,
  limit,
  maxsimRefine,
}) =>
  sails.getDatastore().transaction(async (db) => {
    await sails.sendNativeQuery('SET LOCAL vchordrq.prefilter = on').usingConnection(db);
    await sails
      .sendNativeQuery(`SET LOCAL vchordrq.maxsim_refine = ${Number.parseInt(maxsimRefine, 10)}`)
      .usingConnection(db);

    const { rows } = await sails
      .sendNativeQuery(
        'SELECT wiki_page_id, chunk_index, heading, content, embeddings @# $2::vector(128)[] AS distance ' +
          'FROM wiki_page_chunk WHERE project_id = $1 AND model = $3 AND wiki_page_id = ANY($5::bigint[]) ' +
          'ORDER BY embeddings @# $2::vector(128)[] LIMIT $4',
        [projectId, toVectorArrayLiteral(queryEmbeddings), model, limit, wikiPageIds],
      )
      .usingConnection(db);

    return rows.map((row) => ({
      wikiPageId: row.wiki_page_id,
      chunkIndex: row.chunk_index,
      heading: row.heading,
      content: row.content,
      distance: row.distance,
    }));
  });

module.exports = {
  getHashesByWikiPageId,
  getIndexedVersions,
  replaceForPage,
  searchInProject,
};
