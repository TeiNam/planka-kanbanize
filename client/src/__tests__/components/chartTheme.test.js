/*!
 * chartTheme 유틸 단위 테스트
 * 순서형 색 뽑기(양 끝 유지), 짧은 날짜 형식 검증
 */

import {
  ChartColors,
  ORDINAL_RAMP,
  formatShortDate,
  getOrdinalColors,
} from '../../components/metrics/chartTheme';

describe('getOrdinalColors', () => {
  it('단계가 없으면 빈 배열', () => {
    expect(getOrdinalColors(0)).toEqual([]);
  });

  it('단계가 하나면 기본 계열 색', () => {
    expect(getOrdinalColors(1)).toEqual([ChartColors.SERIES]);
  });

  it('여러 단계는 램프의 처음과 끝을 포함해 고르게 뽑는다', () => {
    expect(getOrdinalColors(2)).toEqual([ORDINAL_RAMP[0], ORDINAL_RAMP[8]]);
    expect(getOrdinalColors(3)).toEqual([ORDINAL_RAMP[0], ORDINAL_RAMP[4], ORDINAL_RAMP[8]]);
    expect(getOrdinalColors(9)).toEqual(ORDINAL_RAMP);
  });

  it('9단계 이하에서는 이웃 단계가 같은 색이 되지 않는다', () => {
    [2, 3, 4, 5, 6, 7, 8, 9].forEach((count) => {
      expect(new Set(getOrdinalColors(count)).size).toBe(count);
    });
  });
});

describe('formatShortDate', () => {
  it('서버 날짜 문자열을 로컬 날짜 기준 M/d 로 보여준다', () => {
    expect(formatShortDate('2025-01-06')).toBe('1/6');
    expect(formatShortDate('2025-12-31')).toBe('12/31');
  });
});
