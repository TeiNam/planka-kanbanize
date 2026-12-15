/*!
 * 프로젝트 설정 "캘린더" 탭 — 주간 보기 표시 시작·종료 시각
 */

import React from 'react';
import { render, screen, fireEvent, within } from '@testing-library/react';

import entryActions from '../../entry-actions';
import CalendarPane from '../../components/projects/ProjectSettingsModal/CalendarPane';

let mockState;
const mockDispatch = jest.fn();

jest.mock('react-redux', () => ({
  useSelector: (selector) => selector(mockState),
  useDispatch: () => mockDispatch,
}));

jest.mock('react-i18next', () => ({
  useTranslation: () => [(key) => key],
}));

jest.mock('../../selectors', () => ({
  __esModule: true,
  default: {
    selectCurrentProject: (state) => state.project,
  },
}));

jest.mock('../../entry-actions', () => ({
  __esModule: true,
  default: {
    updateCurrentProject: jest.fn((data) => ({ type: 'PROJECT_UPDATE', payload: { data } })),
  },
}));

const renderPane = (project = { id: 'p1', calendarStartHour: 6, calendarEndHour: 23 }) => {
  mockState = { project };

  return render(<CalendarPane />);
};

describe('CalendarPane', () => {
  beforeEach(() => {
    mockDispatch.mockClear();
    entryActions.updateCurrentProject.mockClear();
  });

  it('시작은 00:00–23:00, 종료는 01:00–24:00 을 고를 수 있다', () => {
    renderPane();

    const start = screen.getByRole('listbox', { name: 'common.calendarDayStart' });
    const end = screen.getByRole('listbox', { name: 'common.calendarDayEnd' });

    expect(within(start).getAllByRole('option')).toHaveLength(24);
    expect(within(start).getAllByRole('option')[0].textContent).toBe('00:00');
    expect(within(end).getAllByRole('option')).toHaveLength(24);
    expect(within(end).getAllByRole('option')[23].textContent).toBe('24:00');
  });

  it('시작 시각을 고르면 그 값만 저장한다', () => {
    renderPane();

    const start = screen.getByRole('listbox', { name: 'common.calendarDayStart' });
    fireEvent.click(within(start).getByRole('option', { name: '09:00' }));

    expect(mockDispatch).toHaveBeenCalledWith(
      entryActions.updateCurrentProject({ calendarStartHour: 9 }),
    );
  });

  it('시작 이하인 종료, 종료 이상인 시작은 고를 수 없다', () => {
    renderPane({ id: 'p1', calendarStartHour: 9, calendarEndHour: 19 });

    const start = screen.getByRole('listbox', { name: 'common.calendarDayStart' });
    const end = screen.getByRole('listbox', { name: 'common.calendarDayEnd' });

    expect(within(end).getByRole('option', { name: '09:00' }).getAttribute('aria-disabled')).toBe(
      'true',
    );
    expect(within(end).getByRole('option', { name: '10:00' }).getAttribute('aria-disabled')).toBe(
      'false',
    );
    expect(within(start).getByRole('option', { name: '19:00' }).getAttribute('aria-disabled')).toBe(
      'true',
    );
  });
});
