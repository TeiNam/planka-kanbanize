/**
 * 의미 검색 결과 중 질의와 실제로 관련 있어 보이는 것만 남긴다. 거리(distance)는 -MaxSim 이고
 * MaxSim 은 질의 토큰 수만큼 더한 값이라 토큰 수로 나눠 0~1 근처의 평균 유사도로 본다.
 */

// shortcut: KURE-v2 로 고정 자료(test/fixtures/wiki-search-ko.json) 에서 맞춘 값 — 모델을 바꾸면 db/wiki-search-eval.js 로 다시 맞춘다
// 관련 질의의 1위는 0.46~0.73, 관련 없는 질의의 1위는 0.26~0.48 이었다
const MIN_AVERAGE_SIMILARITY = 0.45;
// 관련 질의에서 다른 정답 후보는 1위의 0.72~0.95 — 1위보다 크게 떨어지는 꼬리는 자른다
const MIN_RATIO_TO_TOP = 0.8;

/**
 * @param {{ distance: number }[]} results 가까운 순
 * @param {number} queryTokenCount
 * @returns {{ distance: number }[]}
 */
const keepRelevant = (results, queryTokenCount) => {
  if (results.length === 0 || queryTokenCount <= 0) {
    return [];
  }

  const toSimilarity = ({ distance }) => -distance / queryTokenCount;
  const threshold = Math.max(MIN_AVERAGE_SIMILARITY, MIN_RATIO_TO_TOP * toSimilarity(results[0]));

  return results.filter((result) => toSimilarity(result) >= threshold);
};

module.exports = {
  MIN_AVERAGE_SIMILARITY,
  MIN_RATIO_TO_TOP,
  keepRelevant,
};
