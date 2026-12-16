/**
 * 문서 하나의 의미 검색 조각을 지금 내용에 맞춘다. 바뀐 조각만 임베딩하고,
 * 그사이 문서 판이 바뀌었으면 쓰지 않는다(다음 저장의 동기화가 맞춘다).
 * 저장 흐름 밖에서 부르고(schedule-page), 실패는 로그만 남긴다 — 놓친 것은 재색인이 맞춘다.
 */

const { splitIntoChunks } = require('../../../utils/wiki-chunks');
const { createExclusiveRunner } = require('../../../utils/run-exclusive');

const runExclusive = createExclusiveRunner();

// 옛 조각이 모두 한 모델이면 그 모델, 섞였거나 없으면 null
const getExistingModel = (existing) => {
  const models = _.uniq(existing.map(({ model }) => model));

  return models.length === 1 ? models[0] : null;
};

// Node fetch 는 응답 헤더를 300초까지만 기다린다. 느린 CPU 에서도 한 요청이 넘지 않게, 그리고 임베더가
// 요청을 하나씩 처리하므로 그 뒤에 줄 선 검색 질의가 오래 기다리지 않게 작게 나눠 보낸다
const EMBED_BATCH_SIZE = 4;

const embedBatch = (chunks) =>
  sails.helpers.wikiSearch.embed
    .with({
      kind: 'document',
      texts: chunks.map(({ embedText }) => embedText),
    })
    .intercept('embedderUnavailable', () => 'embedderUnavailable');

// 임베더는 요청을 하나씩 처리하므로 차례로 보낸다. 모델은 마지막 응답의 것(같은 서버라 같다)
const embedDocuments = async (chunks) => {
  const results = [];

  // eslint-disable-next-line no-restricted-syntax
  for (const batch of _.chunk(chunks, EMBED_BATCH_SIZE)) {
    // eslint-disable-next-line no-await-in-loop
    results.push(await embedBatch(batch));
  }

  return {
    model: results[results.length - 1].model,
    embeddings: results.flatMap(({ embeddings }) => embeddings),
  };
};

const getCurrentModel = (shouldRefresh = false) =>
  sails.helpers.wikiSearch.getModel
    .with({ shouldRefresh })
    .intercept('embedderUnavailable', () => 'embedderUnavailable');

// 새로 임베딩할 조각만 벡터를 붙인다. 옛 벡터는 지금 임베더 모델과 같을 때만 다시 쓴다
const buildIndexedChunks = async (chunks, existing) => {
  const existingModel = getExistingModel(existing);
  const currentModel = await getCurrentModel();
  const reusableHashes = new Set(
    existingModel === currentModel ? existing.map(({ contentHash }) => contentHash) : [],
  );
  const missing = chunks.filter(({ contentHash }) => !reusableHashes.has(contentHash));

  if (missing.length === 0) {
    return { model: existingModel, chunks };
  }

  const embedded = await embedDocuments(missing);

  // 기억한 모델과 다른 모델이 답했다(임베더 교체) — 기억을 고치고, 옛 벡터와 섞지 않도록 전부 다시 임베딩
  if (embedded.model !== currentModel) {
    await getCurrentModel(true);
  }

  if (embedded.model !== currentModel && missing.length < chunks.length) {
    const all = await embedDocuments(chunks);

    return {
      model: all.model,
      chunks: chunks.map((chunk, i) => ({ ...chunk, embeddings: all.embeddings[i] })),
    };
  }

  const embeddingsByIndex = new Map(
    missing.map(({ chunkIndex }, i) => [chunkIndex, embedded.embeddings[i]]),
  );

  return {
    model: embedded.model,
    chunks: chunks.map((chunk) =>
      embeddingsByIndex.has(chunk.chunkIndex)
        ? { ...chunk, embeddings: embeddingsByIndex.get(chunk.chunkIndex) }
        : chunk,
    ),
  };
};

const syncPage = async (wikiPageId) => {
  const page = await WikiPage.qm.getOneById(wikiPageId);

  if (!page) {
    return false;
  }

  const existing = await WikiPageChunk.qm.getHashesByWikiPageId(page.id);
  const indexed = await buildIndexedChunks(splitIntoChunks(page), existing);

  return WikiPageChunk.qm.replaceForPage({
    wikiPageId: page.id,
    projectId: page.projectId,
    pageVersion: page.version,
    model: indexed.model,
    chunks: indexed.chunks,
  });
};

module.exports = {
  inputs: {
    wikiPageId: {
      type: 'string',
      required: true,
    },
  },

  exits: {
    embedderUnavailable: {},
  },

  // 썼으면 true, 문서가 없거나 판이 바뀌어 쓰지 않았으면 false
  async fn(inputs) {
    if (!(await sails.helpers.wikiSearch.isEnabled())) {
      return false;
    }

    return runExclusive(inputs.wikiPageId, () => syncPage(inputs.wikiPageId));
  },
};
