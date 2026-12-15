/*!
 * GlobalCalendar 단위 테스트
 * 볼 수 있는 프로젝트가 없을 때의 안내, 기억이 없을 때의 기본 선택(숨김 제외), 모두 껐을 때,
 * 선택을 바꿨을 때의 기억·다시 받기, 프로젝트 표식, 일정 만들기 막힘을 검증한다.
 * localStorage 는 jsdom 것을 쓰고, 오늘은 2026-12-15 로 고정한다.
 */

import React from 'react';
import { render, screen, fireEvent } from '@testing-library/react';

import entryActions from '../../entry-actions';
import Paths from '../../constants/Paths';
import { push } from '../../lib/redux-router';
import { CalendarEventKinds } from '../../constants/Enums';
import GlobalCalendar from '../../components/calendar/GlobalCalendar';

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
    selectCurrentUser: () => ({ defaultCalendarView: 'month' }),
    selectAccessToken: () => 'token',
    selectCurrentUserId: () => 'u1',
    selectCalendarProjectsForCurrentUser: (state) => state.projects,
    selectCalendarDueCards: (state) => state.calendar.dueCards,
    selectCalendarFetchState: (state) => state.calendar,
    makeSelectCalendarEventsByProjectIds: () => (state, projectIds) =>
      state.events.filter(({ projectId }) => projectIds.includes(projectId)),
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

const STORAGE_KEY = 'calendar:project-selection:u1';

const PROJECTS = [
  { id: 'p1', name: 'Alpha', isHidden: false, color: '#257de0' },
  { id: 'p2', name: 'Beta', isHidden: true, color: '#e7763d' },
  { id: 'p3', name: 'Gamma', isHidden: false, color: '#14a488' },
];

const RANGE = { startDate: '2026-11-28', endDate: '2027-01-03' };

const renderCalendar = ({ projects = PROJECTS, dueCards = [], events = [] } = {}) => {
  mockState = {
    projects,
    events,
    calendar: { params: null, isFetching: false, error: null, dueCards },
  };

  return render(<GlobalCalendar />);
};

describe('GlobalCalendar', () => {
  beforeEach(() => {
    jest.useFakeTimers({ now: new Date(2026, 11, 15, 12, 0, 0) });
    window.localStorage.clear();
    mockDispatch.mockClear();
    entryActions.fetchCalendar.mockClear();
  });

  afterEach(() => {
    jest.useRealTimers();
  });

  it('볼 수 있는 프로젝트가 없으면 안내 문구를 보인다', () => {
    renderCalendar({ projects: [] });

    expect(screen.getByText('common.noProjects')).toBeTruthy();
    expect(entryActions.fetchCalendar).not.toHaveBeenCalled();
  });

  it('기억이 없으면 숨김이 아닌 프로젝트만 골라 캘린더를 받는다', () => {
    renderCalendar();

    expect(entryActions.fetchCalendar).toHaveBeenCalledTimes(1);
    expect(entryActions.fetchCalendar).toHaveBeenCalledWith({
      projectIds: ['p1', 'p3'],
      ...RANGE,
    });
  });

  it('모두 끄면 받지 않고 프로젝트를 고르라는 안내를 보인다', () => {
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify({ p1: false, p2: false, p3: false }));

    renderCalendar();

    expect(entryActions.fetchCalendar).not.toHaveBeenCalled();
    expect(screen.getByText('common.selectProjectsToShow')).toBeTruthy();
  });

  it('고른 것을 바꾸면 기억하고 새로 받는다', () => {
    const { container } = renderCalendar();

    const alphaLabel = [...container.querySelectorAll('.ui.label')].find((label) =>
      label.textContent.includes('Alpha'),
    );
    fireEvent.click(alphaLabel.querySelector('.delete.icon'));

    expect(JSON.parse(window.localStorage.getItem(STORAGE_KEY))).toEqual({ p1: false });
    expect(entryActions.fetchCalendar).toHaveBeenCalledTimes(2);
    expect(entryActions.fetchCalendar).toHaveBeenLastCalledWith({ projectIds: ['p3'], ...RANGE });
  });

  it('마감일에는 프로젝트 / 보드, 일정에는 프로젝트 이름이 붙고 고르지 않은 프로젝트 것은 빠진다', () => {
    renderCalendar({
      dueCards: [
        {
          id: 'c1',
          name: 'Ship release',
          dueDate: '2026-12-10T00:00:00.000Z',
          boardId: 'b1',
          boardName: 'Board A',
          projectId: 'p1',
        },
        {
          id: 'c2',
          name: 'Hidden card',
          dueDate: '2026-12-11T00:00:00.000Z',
          boardId: 'b2',
          boardName: 'Board B',
          projectId: 'p2',
        },
      ],
      events: [
        {
          id: 'e1',
          name: 'Offsite',
          eventKind: CalendarEventKinds.ALL_DAY,
          startAt: '2026-12-16T00:00:00.000Z',
          endAt: '2026-12-16T00:00:00.000Z',
          projectId: 'p3',
          isEditable: false,
        },
      ],
    });

    expect(screen.getByRole('button', { name: 'Alpha / Board A · Ship release' })).toBeTruthy();
    expect(screen.getByTitle('Gamma · Offsite')).toBeTruthy();
    expect(screen.queryByText('Hidden card')).toBeNull();
  });

  it('빈 칸을 눌러도 일정 만들기가 뜨지 않는다', () => {
    renderCalendar();

    expect(screen.getByText('15').parentElement.getAttribute('role')).toBeNull();
  });

  it('전체 캘린더라는 제목과 고른 프로젝트 수를 보인다', () => {
    renderCalendar();

    expect(screen.getByRole('heading', { level: 1, name: /common\.globalCalendar/ })).toBeTruthy();
    expect(screen.getByText('common.calendarProjectCount:2')).toBeTruthy();
  });

  it('주소로 바로 들어와 닫으면 홈으로 간다', () => {
    window.history.replaceState(null, '');
    renderCalendar();

    fireEvent.click(screen.getByRole('button', { name: 'action.closeCalendar' }));

    expect(mockDispatch).toHaveBeenCalledWith(push(Paths.ROOT));
  });
});
