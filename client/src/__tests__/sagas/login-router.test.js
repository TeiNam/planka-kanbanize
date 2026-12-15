/*!
 * 로그인 전 주소 처리 saga 테스트
 * 로그인하지 않은 채 캘린더 주소로 들어오면 다른 앱 화면 주소처럼 로그인 화면으로 보낸다
 */

import { call, select } from 'redux-saga/effects';

import selectors from '../../selectors';
import Paths from '../../constants/Paths';
import { goToLogin, handleLocationChange } from '../../sagas/login/services/router';

jest.mock('../../sagas/login/services/login', () => ({
  authenticateWithOidc: jest.fn(),
  authenticateWithOidcCallback: jest.fn(),
}));

const startAt = (path) => {
  const saga = handleLocationChange();

  expect(saga.next().value).toEqual(select(selectors.selectPathsMatch));

  return saga.next({ pattern: { path } }).value;
};

describe('login handleLocationChange saga', () => {
  it.each([
    ['/calendar', Paths.CALENDAR],
    ['/projects/:id/calendar', Paths.PROJECTS_CALENDAR],
    ['/projects/:id', Paths.PROJECTS],
  ])('%s 는 로그인 화면으로 보낸다', (_, path) => {
    expect(startAt(path)).toEqual(call(goToLogin));
  });
});
