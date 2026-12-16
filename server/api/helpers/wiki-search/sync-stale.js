/**
 * 색인이 없거나 문서 판·임베딩 모델과 어긋난 문서를 다시 색인한다. 임베더가 죽어 있던 사이 놓친
 * 동기화를 맞추는 주기 작업(config/bootstrap.js)과 재색인 스크립트가 쓴다.
 * isAll: 모든 문서를 다시 맞춘다(조각 규칙이 바뀐 뒤 등. 바뀌지 않은 조각은 기존 벡터를 그대로 쓴다).
 */

const isStale = (page, indexed, currentModel) =>
  !indexed || indexed.pageVersion !== page.version || indexed.model !== currentModel;

const syncOne = async (wikiPageId) => {
  try {
    const isWritten = await sails.helpers.wikiSearch.syncPage.with({ wikiPageId });

    // 쓰지 않음 = 그사이 지워졌거나 판이 바뀜(그 저장의 동기화가 맞춘다)
    return { status: isWritten ? 'ok' : 'skip' };
  } catch (error) {
    return { status: 'fail', error };
  }
};

module.exports = {
  inputs: {
    isAll: {
      type: 'boolean',
      defaultsTo: false,
    },
    // 문서마다 ({ index, wikiPageId, status: 'ok' | 'skip' | 'fail', error }) — 진행 표시용
    onResult: {
      type: 'ref',
    },
  },

  exits: {
    embedderUnavailable: {},
  },

  // 꺼져 있으면 null, 아니면 { model, pageCount, targetCount, failedCount }
  async fn(inputs) {
    if (!(await sails.helpers.wikiSearch.isEnabled())) {
      return null;
    }

    const model = await sails.helpers.wikiSearch.getModel
      .with({ shouldRefresh: true })
      .intercept('embedderUnavailable', () => 'embedderUnavailable');
    const indexedByPageId = await WikiPageChunk.qm.getIndexedVersions();
    const pages = await WikiPage.find({ omit: ['body'] }).sort('id');
    const targets = inputs.isAll
      ? pages
      : pages.filter((page) => isStale(page, indexedByPageId.get(page.id), model));

    let failedCount = 0;

    // 임베더가 요청을 하나씩 처리하므로 차례로 보낸다
    // eslint-disable-next-line no-restricted-syntax
    for (const [index, page] of targets.entries()) {
      // eslint-disable-next-line no-await-in-loop
      const result = await syncOne(page.id);

      if (result.status === 'fail') {
        failedCount += 1;
      }

      if (inputs.onResult) {
        inputs.onResult({ index, wikiPageId: page.id, ...result });
      }
    }

    return { model, pageCount: pages.length, targetCount: targets.length, failedCount };
  },
};
