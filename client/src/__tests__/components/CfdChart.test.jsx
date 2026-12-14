/*!
 * CfdChart 컴포넌트 단위 테스트
 * 빈 상태, 단계별 Area(listId 기준), 쌓는 순서(완료가 맨 아래), 순서형 색상, 범례 검증
 */

/* eslint-disable react/prop-types */
import React from 'react';
import { render, screen } from '@testing-library/react';

import CfdChart from '../../components/metrics/CfdChart/CfdChart';

// 키와 보간 값을 그대로 보여주는 번역 함수 (예: metricsDaysValue(3))
jest.mock('react-i18next', () => ({
  useTranslation: () => [
    (key, options) => {
      const name = key.replace('common.', '');
      return options ? `${name}(${Object.values(options).join(',')})` : name;
    },
  ],
}));

// Recharts 모킹 - SVG 렌더링 대신 간단한 DOM 요소로 대체
jest.mock('recharts', () => ({
  AreaChart: ({ children }) => <div data-testid="area-chart">{children}</div>,
  Area: ({ dataKey, fill }) => <div data-testid={`area-${dataKey}`} data-fill={fill} />,
  XAxis: () => <div data-testid="x-axis" />,
  YAxis: () => <div data-testid="y-axis" />,
  CartesianGrid: () => <div data-testid="cartesian-grid" />,
  Tooltip: () => <div data-testid="tooltip" />,
  ResponsiveContainer: ({ children }) => <div data-testid="responsive-container">{children}</div>,
}));

describe('CfdChart', () => {
  const mockData = {
    dates: ['2025-01-01', '2025-01-02', '2025-01-03'],
    lists: [
      { listId: 'list-1', name: 'Backlog', counts: [10, 11, 12] },
      { listId: 'list-2', name: 'In Progress', counts: [3, 4, 3] },
      { listId: 'list-3', name: 'Done', counts: [5, 6, 8] },
    ],
  };

  it('데이터가 null일 때 빈 상태를 표시해야 함', () => {
    render(<CfdChart data={null} />);

    expect(screen.getByText('metricsNoData')).toBeTruthy();
  });

  it('lists가 빈 배열일 때 빈 상태를 표시해야 함', () => {
    render(<CfdChart data={{ dates: [], lists: [] }} />);

    expect(screen.getByText('metricsNoData')).toBeTruthy();
  });

  it('날짜가 없을 때 빈 상태를 표시해야 함', () => {
    render(<CfdChart data={{ dates: [], lists: mockData.lists }} />);

    expect(screen.getByText('metricsNoData')).toBeTruthy();
  });

  it('유효한 데이터가 있을 때 차트와 축·그리드·툴팁을 렌더링해야 함', () => {
    render(<CfdChart data={mockData} />);

    expect(screen.getByTestId('area-chart')).toBeTruthy();
    expect(screen.getByTestId('x-axis')).toBeTruthy();
    expect(screen.getByTestId('y-axis')).toBeTruthy();
    expect(screen.getByTestId('cartesian-grid')).toBeTruthy();
    expect(screen.getByTestId('tooltip')).toBeTruthy();
  });

  it('완료(마지막 단계)를 먼저 그려 맨 아래에 쌓아야 함', () => {
    render(<CfdChart data={mockData} />);

    const areas = screen.getAllByTestId(/^area-list/);
    expect(areas.map((area) => area.dataset.testid)).toEqual([
      'area-list-3',
      'area-list-2',
      'area-list-1',
    ]);
  });

  it('단계 순서대로 밝은 색에서 어두운 색으로 칠해야 함', () => {
    render(<CfdChart data={mockData} />);

    expect(screen.getByTestId('area-list-1').getAttribute('data-fill')).toBe('#d1ae94');
    expect(screen.getByTestId('area-list-2').getAttribute('data-fill')).toBe('#84634b');
    expect(screen.getByTestId('area-list-3').getAttribute('data-fill')).toBe('#3d2109');
  });

  it('이름이 같은 목록도 listId 로 구분해야 함', () => {
    render(
      <CfdChart
        data={{
          dates: ['2025-01-01'],
          lists: [
            { listId: 'list-a', name: 'Doing', counts: [1] },
            { listId: 'list-b', name: 'Doing', counts: [2] },
          ],
        }}
      />,
    );

    expect(screen.getByTestId('area-list-a')).toBeTruthy();
    expect(screen.getByTestId('area-list-b')).toBeTruthy();
  });

  it('범례를 워크플로 순서로 표시해야 함', () => {
    render(<CfdChart data={mockData} />);

    const items = screen.getAllByRole('listitem');
    expect(items.map((item) => item.textContent)).toEqual(['Backlog', 'In Progress', 'Done']);
  });
});
