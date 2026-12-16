/**
 * 위키 의미 검색을 쓸 수 있는지: 임베더 주소가 있고 wiki_page_chunk 표(vchord)가 있어야 한다.
 * 표 유무는 처음 한 번만 묻는다(shouldRefresh 로 다시 묻기 — 테스트·재색인용).
 */

let tableExistsPromise = null;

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

    if (!tableExistsPromise || inputs.shouldRefresh) {
      tableExistsPromise = checkTableExists().catch((error) => {
        tableExistsPromise = null;
        throw error;
      });
    }

    return tableExistsPromise;
  },
};
