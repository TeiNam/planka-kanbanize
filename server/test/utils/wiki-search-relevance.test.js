/**
 * 의미 검색 관련도 자르기 단위 테스트.
 */

const { expect } = require('chai');

const { keepRelevant } = require('../../utils/wiki-search-relevance');

const withDistances = (distances) => distances.map((distance, i) => ({ id: i, distance }));

describe('utils/wiki-search-relevance', () => {
  it('keeps results close to the top score', () => {
    // 평균 유사도 0.6, 0.5, 0.47, 0.3 — 기준은 max(0.45, 0.8 × 0.6 = 0.48)
    const results = withDistances([-6, -5, -4.7, -3]);

    expect(keepRelevant(results, 10).map(({ id }) => id)).to.deep.equal([0, 1]);
  });

  it('drops everything when even the top result is below the minimum', () => {
    expect(keepRelevant(withDistances([-4.4, -4]), 10)).to.deep.equal([]);
  });

  it('keeps a result exactly at the minimum', () => {
    expect(keepRelevant(withDistances([-4.5]), 10)).to.have.length(1);
  });

  it('returns nothing for no results', () => {
    expect(keepRelevant([], 10)).to.deep.equal([]);
  });
});
