/*!
 * ProjectCalendar 단위 테스트
 * 보드 필터 칩, 이 프로젝트 하나로 받기, 칩으로 마감일 거르기, 다른 프로젝트 결과 섞임 방지,
 * 받기 실패 경고를 검증한다. 오늘은 2026-12-15 로 고정한다.
 */

import React from 'react';
import { render, screen, fireEvent } from '@testing-library/react';

import entryActions from '../../entry-actions';
import Paths from '../../constants/Paths';
import { push } from '../../lib/redux-router';
import ProjectCalendar from '../../components/calendar/ProjectCalendar';

let mockState;
const mockDispatch = jest.fn();

jest.mock('react-redux', () => ({
  useSelector: (selector) => selector(mockState),
  useDispatch: () => mockDispatch,
}));

jest.mock('react-i18next', () => ({
  // 보간 값은 키 뒤에 ':' 로 붙여 어떤 값이 넘어갔는지 보이게 한다.
  useTranslation: () => [
    (key, options = {}) => {
      const { defaultValue, ...values } = options;

      return defaultValue || [key, ...Object.values(values)].join(':');
    },
    { language: 'en' },
  ],
}));

jest.mock('../../selectors', () => ({
  __esModule: true,
  default: {
    selectPath: (state) => state.path,
    selectCurrentProject: (state) => state.project,
    selectCurrentUser: () => ({ defaultCalendarView: 'month' }),
    selectAccessToken: () => 'token',
    selectCalendarBoardsForCurrentProject: (state) => state.boards,
    selectCalendarEventsForCurrentProject: (state) => state.events,
    selectCalendarDueCards: (state) => state.calendar.dueCards,
    selectCalendarFetchState: (state) => state.calendar,
    selectCanManageCalendarEventsInCurrentProject: () => true,
  },
}));

jest.mock('../../entry-actions', () => ({
  __esModule: true,
  default: {
    fetchCalendar: jest.fn((params) => ({ type: 'CALENDAR_FETCH', payload: { params } })),
  },
}));

jest.mock('../../api', () => ({
  __esModule: true,
  default: {
    // 응답을 끝내지 않아 상태 갱신이 테스트 밖에서 일어나지 않게 한다.
    fetchHolidays: jest.fn(() => new Promise(() => {})),
  },
}));

jest.mock('../../lib/popup', () => {
  // eslint-disable-next-line global-require
  const ReactModule = require('react');

  return {
    usePopup: () => ReactModule.forwardRef(({ children }) => children),
  };
});

const BOARDS = [
  { id: 'b1', name: 'Board A', color: '#257de0' },
  { id: 'b2', name: 'Board B', color: '#e7763d' },
];

const DUE_CARDS = [
  {
    id: 'c1',
    name: 'Card in A',
    dueDate: '2026-12-10T00:00:00.000Z',
    boardId: 'b1',
    projectId: 'p1',
  },
  {
    id: 'c2',
    name: 'Card in B',
    dueDate: '2026-12-11T00:00:00.000Z',
    boardId: 'b2',
    projectId: 'p1',
  },
  {
    id: 'c9',
    name: 'Other project card',
    dueDate: '2026-12-12T00:00:00.000Z',
    boardId: 'bx',
    projectId: 'p2',
  },
];

const renderCalendar = ({ error = null, boards = BOARDS } = {}) => {
  mockState = {
    path: { projectId: 'p1', isCalendarView: true },
    project: { id: 'p1', name: 'Side project' },
    boards,
    events: [],
    calendar: { params: null, isFetching: false, error, dueCards: DUE_CARDS },
  };

  return render(<ProjectCalendar />);
};

describe('ProjectCalendar', () => {
  beforeEach(() => {
    jest.useFakeTimers({ now: new Date(2026, 11, 15, 12, 0, 0) });
    mockDispatch.mockClear();
    entryActions.fetchCalendar.mockClear();
  });

  afterEach(() => {
    jest.useRealTimers();
  });

  it('보드마다 색 견본과 이름이 있는 필터 칩을 보인다', () => {
    renderCalendar();

    const chip = screen.getByRole('button', { name: 'Board A', pressed: true });

    expect(screen.getByRole('button', { name: 'Board B', pressed: true })).toBeTruthy();
    expect(chip.querySelector('[style]').style.backgroundColor).toBe('rgb(37, 125, 224)');
  });

  it('기간이 정해지면 이 프로젝트 하나로 캘린더를 받는다', () => {
    renderCalendar();

    const params = { projectIds: ['p1'], startDate: '2026-11-28', endDate: '2027-01-03' };

    expect(entryActions.fetchCalendar).toHaveBeenCalledWith(params);
    expect(mockDispatch).toHaveBeenCalledWith({ type: 'CALENDAR_FETCH', payload: { params } });
  });

  it('마감일 항목에 보드 이름이 붙는다', () => {
    renderCalendar();

    expect(screen.getByRole('button', { name: 'Board A · Card in A' })).toBeTruthy();
  });

  it('칩을 끄면 그 보드의 마감일이 빠진다', () => {
    renderCalendar();

    fireEvent.click(screen.getByRole('button', { name: 'Board A' }));

    expect(screen.getByRole('button', { name: 'Board A', pressed: false })).toBeTruthy();
    expect(screen.queryByText('Card in A')).toBeNull();
    expect(screen.getByText('Card in B')).toBeTruthy();
  });

  it('다른 프로젝트의 마감일은 보이지 않는다', () => {
    renderCalendar();

    expect(screen.queryByText('Other project card')).toBeNull();
  });

  it('받기에 실패하면 막지 않는 경고를 보이고 그리드는 둔다', () => {
    renderCalendar({ error: { message: 'Network error' } });

    expect(screen.getByText('common.calendarInformationUnavailable')).toBeTruthy();
    expect(screen.getByText('15')).toBeTruthy();
    expect(screen.getByText('Card in B')).toBeTruthy();
  });

  it('프로젝트 이름이 든 제목과 보드 수를 보인다', () => {
    renderCalendar();

    expect(
      screen.getByRole('heading', { level: 1, name: /common\.projectCalendarTitle:Side project/ }),
    ).toBeTruthy();
    expect(screen.getByText('common.calendarBoardCount:2')).toBeTruthy();
  });

  it('주소로 바로 들어와 닫으면 프로젝트의 첫 보드로 간다', () => {
    window.history.replaceState(null, '');
    renderCalendar();

    fireEvent.click(screen.getByRole('button', { name: 'action.closeCalendar' }));

    expect(mockDispatch).toHaveBeenCalledWith(push(Paths.BOARDS.replace(':id', 'b1')));
  });

  it('보드가 없는 프로젝트에서 닫으면 프로젝트 화면으로 간다', () => {
    window.history.replaceState(null, '');
    renderCalendar({ boards: [] });

    fireEvent.click(screen.getByRole('button', { name: 'action.closeCalendar' }));

    expect(mockDispatch).toHaveBeenCalledWith(push(Paths.PROJECTS.replace(':id', 'p1')));
  });
});
