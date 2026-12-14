/*!
 * MetricsFilter 컴포넌트 단위 테스트
 * 기간 프리셋(선택 상태·즉시 적용), 서비스 등급 단일 선택 검증
 */

import React from 'react';
import { fireEvent, render, screen } from '@testing-library/react';

import MetricsFilter from '../../components/metrics/MetricsFilter';

const mockUseSelector = jest.fn();

jest.mock('react-redux', () => ({
  useSelector: (fn) => mockUseSelector(fn),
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
    makeSelectClassesOfServiceByBoardId: () => jest.fn(),
  },
}));

describe('MetricsFilter', () => {
  const value = { days: 30, classOfServiceId: null };
  const mockOnChange = jest.fn();

  beforeEach(() => {
    mockUseSelector.mockReset();
    mockOnChange.mockReset();
  });

  it('기간 프리셋을 모두 보여주고 현재 기간만 눌린 상태여야 함', () => {
    mockUseSelector.mockReturnValue([]);

    render(<MetricsFilter boardId="board-1" value={value} onChange={mockOnChange} />);

    const buttons = screen.getAllByRole('button');
    expect(buttons.map((button) => button.textContent)).toEqual([
      'metricsPeriodPreset(7)',
      'metricsPeriodPreset(14)',
      'metricsPeriodPreset(30)',
      'metricsPeriodPreset(90)',
      'metricsPeriodPreset(180)',
      'metricsPeriodPreset(365)',
    ]);
    expect(buttons.filter((button) => button.getAttribute('aria-pressed') === 'true')).toEqual([
      screen.getByText('metricsPeriodPreset(30)'),
    ]);
  });

  it('프리셋을 누르면 적용 버튼 없이 바로 onChange 를 호출해야 함', () => {
    mockUseSelector.mockReturnValue([]);

    render(<MetricsFilter boardId="board-1" value={value} onChange={mockOnChange} />);
    fireEvent.click(screen.getByText('metricsPeriodPreset(7)'));

    expect(mockOnChange).toHaveBeenCalledWith({ days: 7, classOfServiceId: null });
  });

  it('서비스 등급이 없으면 드롭다운을 숨겨야 함', () => {
    mockUseSelector.mockReturnValue(null);

    render(<MetricsFilter boardId="board-1" value={value} onChange={mockOnChange} />);

    expect(screen.queryByRole('listbox')).toBeNull();
  });

  it('서비스 등급을 하나 고르면 그 id 로 onChange 를 호출해야 함', () => {
    mockUseSelector.mockReturnValue([
      { id: 'cos-1', name: 'Expedite', color: 'red' },
      { id: 'cos-2', name: 'Standard', color: 'blue' },
    ]);

    render(<MetricsFilter boardId="board-1" value={value} onChange={mockOnChange} />);
    fireEvent.click(screen.getByRole('listbox'));
    fireEvent.click(screen.getByRole('option', { name: 'Expedite' }));

    expect(mockOnChange).toHaveBeenCalledWith({ days: 30, classOfServiceId: 'cos-1' });
  });
});
