/**
 * 위키 의미 검색을 쓸 수 있는지: 임베더 주소가 있고 wiki_page_chunk 표(vchord)가 있어야 한다.
 * 표가 있으면 기억하고(shouldRefresh 로 다시 묻기 — 테스트·재색인용), 없으면 기억하지 않는다 —
 * 서버가 뜬 뒤 재색인 스크립트가 표를 만들어도 재시작 없이 켜진다(가벼운 to_regclass 한 번).
 */

let isTableKnown = false;

const checkTableExists = async () => {
  const { rows } = await sails.sendNativeQuery(
    "SELECT to_regclass('wiki_page_chunk') IS NOT NULL AS exists",
  );

  return rows[0].exists;
};

module.exports = {
  inputs: {
    shouldRefresh: {
      type: 'boolean',
      defaultsTo: false,
    },
  },

  async fn(inputs) {
    if (!sails.config.custom.wikiSearchEmbedderUrl) {
      return false;
    }

    if (!isTableKnown || inputs.shouldRefresh) {
      isTableKnown = await checkTableExists();
    }

    return isTableKnown;
  },
};
