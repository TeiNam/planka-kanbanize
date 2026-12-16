/**
 * 임베딩 사이드카(planka-embedder) 호출. 내부 서비스라 outgoing 프록시를 거치지 않는다.
 * 돌려주는 값: { model: '<모델>@<리비전>', embeddings: number[][][] } (texts 와 같은 순서·개수)
 */

const DIMS = 128;
const TIMEOUT_MS_BY_KIND = {
  query: 30000,
  document: 300000,
};

const isVector = (vector) =>
  Array.isArray(vector) && vector.length === DIMS && vector.every(Number.isFinite);

// 임베더 응답은 신뢰 경계 밖 — 모양·숫자를 다 확인한 뒤에만 SQL 리터럴로 쓴다
const isValidResponse = (body, count) =>
  _.isPlainObject(body) &&
  _.isString(body.model) &&
  _.isString(body.revision) &&
  Array.isArray(body.embeddings) &&
  body.embeddings.length === count &&
  body.embeddings.every(
    (tokens) => Array.isArray(tokens) && tokens.length > 0 && tokens.every(isVector),
  );

const requestEmbeddings = async (kind, texts) => {
  const url = new URL('/embed', sails.config.custom.wikiSearchEmbedderUrl);

  const response = await fetch(url, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ kind, texts }),
    signal: AbortSignal.timeout(TIMEOUT_MS_BY_KIND[kind]),
  });

  if (!response.ok) {
    throw new Error(`status ${response.status}`);
  }

  return response.json();
};

module.exports = {
  inputs: {
    kind: {
      type: 'string',
      isIn: Object.keys(TIMEOUT_MS_BY_KIND),
      required: true,
    },
    texts: {
      type: 'ref',
      required: true,
    },
  },

  exits: {
    embedderUnavailable: {},
  },

  async fn(inputs) {
    const { kind, texts } = inputs;

    let body;

    try {
      body = await requestEmbeddings(kind, texts);
    } catch (error) {
      sails.log.warn(
        `[wiki-search] 임베더 호출 실패(${kind}, ${texts.length}개): ${error.message}`,
      );
      throw 'embedderUnavailable';
    }

    if (!isValidResponse(body, texts.length)) {
      sails.log.warn(`[wiki-search] 임베더 응답 형식이 맞지 않음(${kind}, ${texts.length}개)`);
      throw 'embedderUnavailable';
    }

    return {
      model: `${body.model}@${body.revision}`,
      embeddings: body.embeddings,
    };
  },
};
