/**
 * 위키 저장 뒤 의미 검색 색인을 요청 흐름 밖에서 돌린다. 임베더가 죽어도 저장에는 영향이 없다.
 */

module.exports = {
  sync: true,

  inputs: {
    wikiPageId: {
      type: 'string',
      required: true,
    },
  },

  fn(inputs) {
    setImmediate(async () => {
      try {
        await sails.helpers.wikiSearch.syncPage.with(inputs);
      } catch (error) {
        // 임베더 실패는 embed 에서 이미 경고로 남겼다
        if (error.code !== 'embedderUnavailable') {
          sails.log.error(
            `[wiki-search] 문서 ${inputs.wikiPageId} 색인 실패: ${error.message} ${error.raw || ''}`,
          );
        }
      }
    });
  },
};
