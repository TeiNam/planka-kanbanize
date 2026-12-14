/*!
 * RunChart 컴포넌트 단위 테스트
 * 빈 상태, 완료 순서 기반 점 데이터, 단일 Y축, 85% 기준선 검증
 */

/* eslint-disable react/prop-types */
import React from 'react';
import { render, screen } from '@testing-library/react';

import RunChart from '../../components/metrics/RunChart/RunChart';

jest.mock('react-i18next', () => ({
  useTranslation: () => [
    (key, options) => {
      const name = key.replace('common.', '');
      return options ? `${name}(${Object.values(options).join(',')})` : name;
    },
  ],
}));

// Recharts 모킹 - 점 데이터와 기준선 속성을 DOM 으로 노출
jest.mock('recharts', () => ({
  ScatterChart: ({ children }) => <div data-testid="scatter-chart">{children}</div>,
  Scatter: ({ data }) => <div data-testid="scatter" data-points={JSON.stringify(data)} />,
  XAxis: () => <div data-testid="x-axis" />,
  YAxis: () => <div data-testid="y-axis" />,
  CartesianGrid: () => <div data-testid="cartesian-grid" />,
  Tooltip: () => <div data-testid="tooltip" />,
  ReferenceLine: ({ y, label }) => (
    <div data-testid="reference-line" data-y={y} data-label={label?.value || ''} />
  ),
  ResponsiveContainer: ({ children }) => <div data-testid="responsive-container">{children}</div>,
}));

describe('RunChart', () => {
  const mockData = {
    values: [3, 5, 7, 2, 10, 4],
    percentile85: 9,
  };

  it('데이터가 null일 때 빈 상태를 표시해야 함', () => {
    render(<RunChart data={null} />);

    expect(screen.getByText('metricsNoData')).toBeTruthy();
  });

  it('values가 빈 배열일 때 빈 상태를 표시해야 함', () => {
    render(<RunChart data={{ values: [], percentile85: 0 }} />);

    expect(screen.getByText('metricsNoData')).toBeTruthy();
  });

  it('카드마다 완료 순서(1부터)와 리드타임으로 점을 찍어야 함', () => {
    render(<RunChart data={mockData} />);

    const points = JSON.parse(screen.getByTestId('scatter').getAttribute('data-points'));
    expect(points).toEqual([
      { order: 1, days: 3 },
      { order: 2, days: 5 },
      { order: 3, days: 7 },
      { order: 4, days: 2 },
      { order: 5, days: 10 },
      { order: 6, days: 4 },
    ]);
  });

  it('Y축은 하나만 있어야 함 (처리량은 별도 차트)', () => {
    render(<RunChart data={mockData} />);

    expect(screen.getAllByTestId('y-axis')).toHaveLength(1);
  });

  it('85% 기준선을 긋고 일수를 라벨로 보여야 함', () => {
    render(<RunChart data={mockData} />);

    const referenceLine = screen.getByTestId('reference-line');
    expect(referenceLine.getAttribute('data-y')).toBe('9');
    expect(referenceLine.getAttribute('data-label')).toBe(
      'metricsPercentile85Label(metricsDaysValue(9))',
    );
  });
});
