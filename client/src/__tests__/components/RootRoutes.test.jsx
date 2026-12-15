/*!
 * 화면 라우트 테스트
 * 캘린더 주소가 앱 화면(Core)으로 가고 없는 주소 화면(GhostError)으로 빠지지 않는지 확인한다
 */

import React from 'react';
import { render, screen } from '@testing-library/react';
import { combineReducers, legacy_createStore as createStore } from 'redux';
import { createMemoryHistory } from 'history';

import Root from '../../components/common/Root';
import Paths from '../../constants/Paths';
import { createRouterReducer } from '../../lib/redux-router';

jest.mock('../../components/common/Core', () => () => 'core-screen');
jest.mock('../../components/common/Login', () => () => 'login-screen');
jest.mock('../../components/common/GhostError', () => () => 'not-found-screen');

jest.mock('@gravity-ui/uikit', () => ({
  ThemeProvider: ({ children }) => children,
  ToasterProvider: ({ children }) => children,
}));

jest.mock('@gravity-ui/uikit/toaster-singleton', () => ({ toaster: {} }));

const renderAt = (pathname) => {
  const history = createMemoryHistory({ initialEntries: [pathname] });
  const store = createStore(combineReducers({ router: createRouterReducer(history) }));

  render(<Root store={store} history={history} />);
};

describe('화면 라우트', () => {
  it('/calendar 는 앱 화면으로 간다', () => {
    renderAt(Paths.CALENDAR);

    expect(screen.getByText('core-screen')).toBeTruthy();
  });

  it('/projects/:id/calendar 는 앱 화면으로 간다', () => {
    renderAt(Paths.PROJECTS_CALENDAR.replace(':id', '1'));

    expect(screen.getByText('core-screen')).toBeTruthy();
  });

  it('없는 주소는 여전히 없는 주소 화면이다', () => {
    renderAt('/no-such-page');

    expect(screen.getByText('not-found-screen')).toBeTruthy();
  });
});
