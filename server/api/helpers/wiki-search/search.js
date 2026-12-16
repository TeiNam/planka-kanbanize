/**
 * 한 프로젝트의 위키에서 질의와 뜻이 가까운 문서들. 문서마다 가장 가까운 절 하나, 최대 10개.
 * 관련도가 낮은 꼬리는 자른다(없으면 빈 목록).
 * 아카이브된 문서와 아카이브된 문서 아래 문서는 뺀다(색인은 그대로 두고 검색할 때 거른다).
 */

const { buildSnippet } = require('../../../utils/wiki-chunks');
const { getEffectivelyArchivedIds } = require('../../../utils/wiki-archive');
const { keepRelevant } = require('../../../utils/wiki-search-relevance');

const MAX_RESULTS = 10;
// 문서별 1개로 줄인 뒤에도 10개가 남도록 넉넉히 가져온다
const CANDIDATE_LIMIT = 100;
// vchordrq 가 근사 후보 중 정확한 MaxSim 으로 다시 매길 개수
const MAXSIM_REFINE = 200;

module.exports = {
  inputs: {
    projectId: {
      type: 'string',
      required: true,
    },
    query: {
      type: 'string',
      required: true,
    },
  },

  exits: {
    embedderUnavailable: {},
  },

  async fn(inputs) {
    const { projectId, query } = inputs;

    const { model, embeddings } = await sails.helpers.wikiSearch.embed
      .with({ kind: 'query', texts: [query] })
      .intercept('embedderUnavailable', () => 'embedderUnavailable');

    const pages = await WikiPage.qm.getByProjectId(projectId);
    const archivedIds = getEffectivelyArchivedIds(pages);
    const wikiPageIds = pages.map(({ id }) => id).filter((id) => !archivedIds.has(id));

    if (wikiPageIds.length === 0) {
      return [];
    }

    const candidates = await WikiPageChunk.qm.searchInProject({
      projectId,
      wikiPageIds,
      model,
      queryEmbeddings: embeddings[0],
      limit: CANDIDATE_LIMIT,
      maxsimRefine: MAXSIM_REFINE,
    });

    // 후보는 가까운 순이라 문서별 첫 조각이 그 문서의 가장 가까운 절이다
    return keepRelevant(_.uniqBy(candidates, 'wikiPageId'), embeddings[0].length)
      .slice(0, MAX_RESULTS)
      .map(({ wikiPageId, heading, content, distance }) => ({
        wikiPageId,
        heading,
        snippet: buildSnippet(content, query),
        distance,
      }));
  },
};
