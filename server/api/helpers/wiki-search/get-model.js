/**
 * 임베더가 지금 쓰는 모델('<모델>@<리비전>'). 옛 벡터를 다시 써도 되는지 가를 때 쓴다.
 * 이미지 교체 전까지 바뀌지 않으므로 한 번 물어 기억한다(shouldRefresh 로 다시 묻기 — 재색인·응답 모델이 다를 때).
 */

const HEALTH_TIMEOUT_MS = 10000;

let modelPromise = null;

const requestModel = async () => {
  const url = new URL('/health', sails.config.custom.wikiSearchEmbedderUrl);
  const response = await fetch(url, { signal: AbortSignal.timeout(HEALTH_TIMEOUT_MS) });

  if (!response.ok) {
    throw new Error(`status ${response.status}`);
  }

  const body = await response.json();

  // 응답은 신뢰 경계 밖 — 모델 이름은 DB 에 그대로 들어가므로 모양을 확인한다
  if (!_.isPlainObject(body) || !_.isString(body.model) || !_.isString(body.revision)) {
    throw new Error('malformed health response');
  }

  return `${body.model}@${body.revision}`;
};

module.exports = {
  inputs: {
    shouldRefresh: {
      type: 'boolean',
      defaultsTo: false,
    },
  },

  exits: {
    embedderUnavailable: {},
  },

  async fn(inputs) {
    if (!modelPromise || inputs.shouldRefresh) {
      modelPromise = requestModel();
    }

    const pending = modelPromise;

    try {
      return await pending;
    } catch (error) {
      // 실패는 기억하지 않는다(사이에 새로 물었으면 그 결과는 둔다)
      if (modelPromise === pending) {
        modelPromise = null;
      }

      sails.log.warn(`[wiki-search] 임베더 모델 확인 실패: ${error.message}`);
      throw 'embedderUnavailable';
    }
  },
};
