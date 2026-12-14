/*!
 * MetricsDashboard 컴포넌트 단위 테스트
 * 마운트 시 4개 지표 요청(로컬 날짜 기간), 기간 변경 재요청, 늦게 온 이전 응답 무시, 실패 안내와 재시도 검증
 */

/* eslint-disable react/prop-types */
import React from 'react';
import { act, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { format, subDays } from 'date-fns';

import api from '../../api';
import MetricsDashboard from '../../components/metrics/MetricsDashboard';

jest.mock('react-redux', () => ({
  useSelector: (selector) => selector({}),
}));

jest.mock('react-i18next', () => ({
  useTranslation: () => [
    (key, options) => {
      const name = key.replace('common.', '');
      return options ? `${name}(${Object.values(options).join(',')})` : name;
    },
  ],
}));

jest.mock('../../selectors', () => ({
  __esModule: true,
  default: {
    selectAccessToken: () => 'access-token',
    makeSelectClassesOfServiceByBoardId: () => () => [],
  },
}));

jest.mock('../../api', () => ({
  __esModule: true,
  default: {
    fetchCfd: jest.fn(),
    fetchLeadTime: jest.fn(),
    fetchThroughput: jest.fn(),
    fetchWipAging: jest.fn(),
  },
}));

// 차트는 받은 data 를 그대로 노출하는 모형으로 대체
jest.mock('../../components/metrics/CfdChart', () => {
  return function MockCfdChart({ data }) {
    return <div data-testid="cfd-chart">{JSON.stringify(data)}</div>;
  };
});
jest.mock('../../components/metrics/LeadTimeHistogram', () => {
  return function MockLeadTimeHistogram({ data }) {
    return <div data-testid="lead-time-histogram">{JSON.stringify(data)}</div>;
  };
});
jest.mock('../../components/metrics/RunChart', () => {
  return function MockRunChart({ data }) {
    return <div data-testid="run-chart">{JSON.stringify(data)}</div>;
  };
});
jest.mock('../../components/metrics/ThroughputChart', () => {
  return function MockThroughputChart({ data }) {
    return <div data-testid="throughput-chart">{JSON.stringify(data)}</div>;
  };
});
jest.mock('../../components/metrics/WipAgingChart', () => {
  return function MockWipAgingChart({ data }) {
    return <div data-testid="wip-aging-chart">{JSON.stringify(data)}</div>;
  };
});

const FETCHERS = ['fetchCfd', 'fetchLeadTime', 'fetchThroughput', 'fetchWipAging'];

const leadTimeOf = (values) => ({ values, percentile85: 1, median: 1 });

const resolveAll = (leadTime) => {
  api.fetchCfd.mockResolvedValue({ item: { dates: [], lists: [] } });
  api.fetchLeadTime.mockResolvedValue({ item: leadTime });
  api.fetchThroughput.mockResolvedValue({ item: { weeks: [], average: 0 } });
  api.fetchWipAging.mockResolvedValue({ item: { lists: [] } });
};

const expectedPeriod = (days) => {
  const today = new Date();

  return {
    startDate: format(subDays(today, days - 1), 'yyyy-MM-dd'),
    endDate: format(today, 'yyyy-MM-dd'),
  };
};

describe('MetricsDashboard', () => {
  beforeEach(() => {
    FETCHERS.forEach((name) => api[name].mockReset());
  });

  it('제목과 설명을 렌더링해야 함', async () => {
    resolveAll(leadTimeOf([1]));

    render(<MetricsDashboard boardId="board-1" />);

    expect(screen.getByRole('heading', { level: 2 }).textContent).toBe('metricsDashboard');
    expect(screen.getByText('metricsDashboardDescription')).toBeTruthy();
    await screen.findByTestId('run-chart');
  });

  it('마운트 시 최근 30일(로컬 날짜)로 4개 지표를 요청해야 함', async () => {
    resolveAll(leadTimeOf([1]));

    render(<MetricsDashboard boardId="board-1" />);
    await screen.findByTestId('run-chart');

    FETCHERS.forEach((name) => {
      expect(api[name]).toHaveBeenCalledTimes(1);
      expect(api[name]).toHaveBeenCalledWith('board-1', expectedPeriod(30), {
        Authorization: 'Bearer access-token',
      });
    });
  });

  it('첫 응답 전에는 차트 대신 스켈레톤을 보여야 함', async () => {
    resolveAll(leadTimeOf([1]));

    render(<MetricsDashboard boardId="board-1" />);

    expect(screen.queryByTestId('cfd-chart')).toBeNull();
    expect(await screen.findByTestId('cfd-chart')).toBeTruthy();
  });

  it('기간 프리셋을 고르면 그 기간으로 다시 요청해야 함', async () => {
    resolveAll(leadTimeOf([1]));

    render(<MetricsDashboard boardId="board-1" />);
    await screen.findByTestId('run-chart');
    fireEvent.click(screen.getByText('metricsPeriodPreset(7)'));

    await waitFor(() => expect(api.fetchCfd).toHaveBeenCalledTimes(2));
    expect(api.fetchCfd).toHaveBeenLastCalledWith('board-1', expectedPeriod(7), {
      Authorization: 'Bearer access-token',
    });
  });

  it('늦게 도착한 이전 기간의 응답은 버려야 함', async () => {
    resolveAll(leadTimeOf([1]));

    let resolveSlowLeadTime;
    api.fetchLeadTime
      .mockImplementationOnce(
        () =>
          new Promise((resolve) => {
            resolveSlowLeadTime = resolve;
          }),
      )
      .mockResolvedValueOnce({ item: leadTimeOf([7, 7]) });

    render(<MetricsDashboard boardId="board-1" />);
    fireEvent.click(screen.getByText('metricsPeriodPreset(7)'));
    await waitFor(() =>
      expect(screen.getByTestId('run-chart').textContent).toBe(JSON.stringify(leadTimeOf([7, 7]))),
    );

    await act(async () => {
      resolveSlowLeadTime({ item: leadTimeOf([30]) });
    });

    expect(screen.getByTestId('run-chart').textContent).toBe(JSON.stringify(leadTimeOf([7, 7])));
  });

  it('요청이 실패하면 알리고, 다시 시도하면 재요청해야 함', async () => {
    resolveAll(leadTimeOf([1]));
    api.fetchCfd.mockRejectedValueOnce(new Error('network'));

    render(<MetricsDashboard boardId="board-1" />);

    expect((await screen.findByRole('alert')).textContent).toContain('metricsLoadFailed');
    expect(screen.getByTestId('cfd-chart').textContent).toBe('null');

    fireEvent.click(screen.getByText('metricsRetry'));

    await waitFor(() => expect(screen.queryByRole('alert')).toBeNull());
    expect(api.fetchCfd).toHaveBeenCalledTimes(2);
  });
});
