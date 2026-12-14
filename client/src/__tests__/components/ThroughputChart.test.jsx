/*!
 * ThroughputChart 컴포넌트 단위 테스트
 * 빈 상태, 서버 응답의 weekStart 사용, 평균 기준선 검증
 */

/* eslint-disable react/prop-types */
import React from 'react';
import { render, screen } from '@testing-library/react';

import ThroughputChart from '../../components/metrics/ThroughputChart/ThroughputChart';

jest.mock('react-i18next', () => ({
  useTranslation: () => [
    (key, options) => {
      const name = key.replace('common.', '');
      return options ? `${name}(${Object.values(options).join(',')})` : name;
    },
  ],
}));

jest.mock('recharts', () => ({
  BarChart: ({ children, data }) => (
    <div data-testid="bar-chart" data-weeks={JSON.stringify(data)}>
      {children}
    </div>
  ),
  Bar: ({ dataKey, fill }) => <div data-testid={`bar-${dataKey}`} data-fill={fill} />,
  XAxis: ({ dataKey }) => <div data-testid="x-axis" data-key={dataKey} />,
  YAxis: () => <div data-testid="y-axis" />,
  CartesianGrid: () => <div data-testid="cartesian-grid" />,
  Tooltip: () => <div data-testid="tooltip" />,
  ReferenceLine: ({ y, label }) => (
    <div data-testid="reference-line" data-y={y} data-label={label?.value || ''} />
  ),
  ResponsiveContainer: ({ children }) => <div data-testid="responsive-container">{children}</div>,
}));

describe('ThroughputChart', () => {
  // 서버 calculate-throughput 응답 형태 그대로
  const mockData = {
    weeks: [
      { weekStart: '2025-01-06', count: 4 },
      { weekStart: '2025-01-13', count: 6 },
      { weekStart: '2025-01-20', count: 3 },
    ],
    average: 4.3,
  };

  it('데이터가 null일 때 빈 상태를 표시해야 함', () => {
    render(<ThroughputChart data={null} />);

    expect(screen.getByText('metricsNoData')).toBeTruthy();
  });

  it('weeks가 빈 배열일 때 빈 상태를 표시해야 함', () => {
    render(<ThroughputChart data={{ weeks: [], average: 0 }} />);

    expect(screen.getByText('metricsNoData')).toBeTruthy();
  });

  it('주 라벨로 서버의 weekStart 필드를 써야 함', () => {
    render(<ThroughputChart data={mockData} />);

    expect(screen.getByTestId('x-axis').getAttribute('data-key')).toBe('weekStart');
    expect(JSON.parse(screen.getByTestId('bar-chart').getAttribute('data-weeks'))).toEqual(
      mockData.weeks,
    );
    expect(screen.getByTestId('bar-count').getAttribute('data-fill')).toBe('#84634b');
  });

  it('평균 기준선을 그어야 함', () => {
    render(<ThroughputChart data={mockData} />);

    const referenceLine = screen.getByTestId('reference-line');
    expect(referenceLine.getAttribute('data-y')).toBe('4.3');
    expect(referenceLine.getAttribute('data-label')).toBe('metricsAverageLabel(4.3)');
  });

  it('평균이 0이면 기준선을 생략해야 함', () => {
    render(
      <ThroughputChart data={{ weeks: [{ weekStart: '2025-01-06', count: 0 }], average: 0 }} />,
    );

    expect(screen.queryByTestId('reference-line')).toBeNull();
  });
});
