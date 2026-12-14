/*!
 * LeadTimeHistogram 컴포넌트 단위 테스트
 * 빈 상태, 2일 구간 집계, 85% 기준선 위치·라벨 검증
 */

/* eslint-disable react/prop-types */
import React from 'react';
import { render, screen } from '@testing-library/react';

import LeadTimeHistogram from '../../components/metrics/LeadTimeHistogram/LeadTimeHistogram';

jest.mock('react-i18next', () => ({
  useTranslation: () => [
    (key, options) => {
      const name = key.replace('common.', '');
      return options ? `${name}(${Object.values(options).join(',')})` : name;
    },
  ],
}));

// Recharts 모킹 - 구간 데이터와 기준선 속성을 DOM 으로 노출
jest.mock('recharts', () => ({
  BarChart: ({ children, data }) => (
    <div data-testid="bar-chart" data-buckets={JSON.stringify(data)}>
      {children}
    </div>
  ),
  Bar: ({ dataKey, fill }) => <div data-testid={`bar-${dataKey}`} data-fill={fill} />,
  XAxis: () => <div data-testid="x-axis" />,
  YAxis: () => <div data-testid="y-axis" />,
  CartesianGrid: () => <div data-testid="cartesian-grid" />,
  Tooltip: () => <div data-testid="tooltip" />,
  ReferenceLine: ({ x, label }) => (
    <div data-testid="reference-line" data-x={x} data-label={label?.value || ''} />
  ),
  ResponsiveContainer: ({ children }) => <div data-testid="responsive-container">{children}</div>,
}));

const getBuckets = () => JSON.parse(screen.getByTestId('bar-chart').getAttribute('data-buckets'));

describe('LeadTimeHistogram', () => {
  const mockData = {
    values: [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 12, 14, 15, 18, 20],
    percentile85: 18,
  };

  it('데이터가 null일 때 빈 상태를 표시해야 함', () => {
    render(<LeadTimeHistogram data={null} />);

    expect(screen.getByText('metricsNoData')).toBeTruthy();
  });

  it('values가 빈 배열일 때 빈 상태를 표시해야 함', () => {
    render(<LeadTimeHistogram data={{ values: [], percentile85: 0 }} />);

    expect(screen.getByText('metricsNoData')).toBeTruthy();
  });

  it('2일 구간으로 카드 수를 세고 최댓값 구간에서 끝나야 함', () => {
    render(<LeadTimeHistogram data={mockData} />);

    const buckets = getBuckets();
    expect(buckets.map((bucket) => bucket.label)).toEqual([
      '0',
      '2',
      '4',
      '6',
      '8',
      '10',
      '12',
      '14',
      '16',
      '18',
      '20',
    ]);
    expect(buckets.map((bucket) => bucket.count)).toEqual([1, 2, 2, 2, 2, 1, 1, 2, 0, 1, 1]);
  });

  it('막대를 계열 색으로 칠해야 함', () => {
    render(<LeadTimeHistogram data={mockData} />);

    expect(screen.getByTestId('bar-count').getAttribute('data-fill')).toBe('#84634b');
  });

  it('85% 기준선을 해당 구간에 긋고 일수를 라벨로 보여야 함', () => {
    render(<LeadTimeHistogram data={mockData} />);

    const referenceLine = screen.getByTestId('reference-line');
    expect(referenceLine.getAttribute('data-x')).toBe('18');
    expect(referenceLine.getAttribute('data-label')).toBe(
      'metricsPercentile85Label(metricsDaysValue(18))',
    );
  });

  it('단일 값 데이터도 기준선이 있는 구간까지 렌더링해야 함', () => {
    render(<LeadTimeHistogram data={{ values: [5], percentile85: 5 }} />);

    expect(getBuckets().map((bucket) => bucket.count)).toEqual([0, 0, 1]);
    expect(screen.getByTestId('reference-line').getAttribute('data-x')).toBe('4');
  });
});
