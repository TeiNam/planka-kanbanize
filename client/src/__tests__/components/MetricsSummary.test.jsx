/*!
 * MetricsSummary 컴포넌트 단위 테스트
 * 핵심 수치(85% 리드타임·중앙값·완료·처리량·진행 중), 데이터 없음, 로딩 상태 검증
 */

import React from 'react';
import { render, screen } from '@testing-library/react';

import MetricsSummary from '../../components/metrics/MetricsSummary';

jest.mock('react-i18next', () => ({
  useTranslation: () => [
    (key, options) => {
      const name = key.replace('common.', '');
      return options ? `${name}(${Object.values(options).join(',')})` : name;
    },
  ],
}));

const getValues = (container) =>
  Array.from(container.querySelectorAll('dt + dd')).map((dd) => dd.textContent);

describe('MetricsSummary', () => {
  const leadTime = { values: [2, 4, 6, 9, 18], percentile85: 14.4, median: 6 };
  const throughput = { average: 2.5 };
  const wipAging = { lists: [{ cards: [{}, {}] }, { cards: [{}] }] };

  it('대표 수치와 맥락 수치를 단위와 함께 보여야 함', () => {
    const { container } = render(
      <MetricsSummary leadTime={leadTime} throughput={throughput} wipAging={wipAging} />,
    );

    expect(getValues(container)).toEqual([
      '14.4metricsDaysUnit',
      '6metricsDaysUnit',
      '5metricsCardsUnit',
      '2.5metricsPerWeekUnit',
      '3metricsCardsUnit',
    ]);
    expect(screen.getByText('metricsLeadTime85Caption(5,metricsDaysValue(14.4))')).toBeTruthy();
  });

  it('완료 카드가 없으면 리드타임 칸을 비우고 이유를 보여야 함', () => {
    const { container } = render(
      <MetricsSummary
        leadTime={{ values: [], percentile85: 0, median: 0 }}
        throughput={throughput}
        wipAging={wipAging}
      />,
    );

    expect(getValues(container)).toEqual([
      '–',
      '–',
      '0metricsCardsUnit',
      '2.5metricsPerWeekUnit',
      '3metricsCardsUnit',
    ]);
    expect(screen.getByText('metricsNoCompletedCards')).toBeTruthy();
  });

  it('불러오지 못한 지표는 대시로 보여야 함', () => {
    const { container } = render(<MetricsSummary />);

    expect(getValues(container)).toEqual(['–', '–', '–', '–', '–']);
  });

  it('로딩 중에는 숫자 대신 스켈레톤만 보여야 함', () => {
    const { container } = render(
      <MetricsSummary leadTime={leadTime} throughput={throughput} wipAging={wipAging} isLoading />,
    );

    expect(getValues(container)).toEqual(['', '', '', '', '']);
    expect(container.querySelectorAll('[aria-hidden="true"]')).toHaveLength(5);
  });
});
