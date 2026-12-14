/*!
 * WipAgingChart 컴포넌트 단위 테스트
 * 빈 상태, 체류 일수별 상태 색(경계값 포함), 범례 라벨, 컬럼 눈금 검증
 */

/* eslint-disable react/prop-types */
import React from 'react';
import { render, screen } from '@testing-library/react';

import WipAgingChart from '../../components/metrics/WipAgingChart/WipAgingChart';

jest.mock('react-i18next', () => ({
  useTranslation: () => [
    (key, options) => {
      const name = key.replace('common.', '');
      return options ? `${name}(${Object.values(options).join(',')})` : name;
    },
  ],
}));

// Recharts 모킹 - Cell 색과 X축 눈금 라벨을 DOM 으로 노출
jest.mock('recharts', () => ({
  ScatterChart: ({ children }) => <div data-testid="scatter-chart">{children}</div>,
  Scatter: ({ children, data }) => (
    <div data-testid="scatter" data-count={data ? data.length : 0}>
      {children}
    </div>
  ),
  XAxis: ({ ticks, tickFormatter }) => (
    <div data-testid="x-axis">
      {ticks.map((tick) => (
        <span key={tick} data-testid="x-tick">
          {tickFormatter(tick)}
        </span>
      ))}
    </div>
  ),
  YAxis: () => <div data-testid="y-axis" />,
  CartesianGrid: () => <div data-testid="cartesian-grid" />,
  Tooltip: () => <div data-testid="tooltip" />,
  ResponsiveContainer: ({ children }) => <div data-testid="responsive-container">{children}</div>,
  Cell: ({ fill }) => <div data-testid="cell" data-fill={fill} />,
}));

const buildData = (ages) => ({
  lists: [
    {
      listId: 'list-1',
      name: 'In Progress',
      cards: ages.map((age, index) => ({ cardId: `card-${index}`, name: `Task ${index}`, age })),
    },
  ],
});

describe('WipAgingChart', () => {
  // 서버 calculate-wip-aging 응답 형태 그대로
  const mockData = {
    lists: [
      {
        listId: 'list-1',
        name: 'In Progress',
        cards: [
          { cardId: 'card-1', name: 'Task A', age: 3 },
          { cardId: 'card-2', name: 'Task B', age: 7 },
        ],
      },
      {
        listId: 'list-2',
        name: 'Very Long Review Column',
        cards: [{ cardId: 'card-3', name: 'Task C', age: 12 }],
      },
      { listId: 'list-3', name: 'Testing', cards: [] },
    ],
  };

  it('데이터가 null일 때 빈 상태를 표시해야 함', () => {
    render(<WipAgingChart data={null} />);

    expect(screen.getByText('metricsNoCardsInProgress')).toBeTruthy();
  });

  it('진행 중 카드가 하나도 없을 때 빈 상태를 표시해야 함', () => {
    render(<WipAgingChart data={{ lists: [{ listId: 'list-1', name: 'Doing', cards: [] }] }} />);

    expect(screen.getByText('metricsNoCardsInProgress')).toBeTruthy();
  });

  it('카드 수만큼 점(Cell)을 그려야 함', () => {
    render(<WipAgingChart data={mockData} />);

    expect(screen.getByTestId('scatter').getAttribute('data-count')).toBe('3');
    expect(screen.getAllByTestId('cell')).toHaveLength(3);
  });

  it('체류 일수에 따라 상태 색을 칠해야 함 (5일 미만 / 5~10일 / 10일 초과)', () => {
    render(<WipAgingChart data={buildData([4, 5, 10, 11])} />);

    const fills = screen.getAllByTestId('cell').map((cell) => cell.getAttribute('data-fill'));
    expect(fills).toEqual(['#3f8f5f', '#d9a520', '#d9a520', '#9b1c1c']);
  });

  it('상태 범례를 라벨과 함께 표시해야 함', () => {
    render(<WipAgingChart data={mockData} />);

    const items = screen.getAllByRole('listitem');
    expect(items.map((item) => item.textContent)).toEqual([
      'metricsAgeUnder5',
      'metricsAge5To10',
      'metricsAgeOver10',
    ]);
  });

  it('빈 컬럼을 포함해 모든 컬럼 눈금을 표시하고 긴 이름은 줄여야 함', () => {
    render(<WipAgingChart data={mockData} />);

    const ticks = screen.getAllByTestId('x-tick').map((tick) => tick.textContent);
    expect(ticks).toEqual(['In Progress', 'Very Long R…', 'Testing']);
  });
});
