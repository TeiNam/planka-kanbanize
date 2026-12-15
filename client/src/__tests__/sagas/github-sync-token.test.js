/*!
 * GitHub 동기화 토큰 저장 saga 테스트
 * 토큰은 API 요청에만 싣고 리듀서·로거로 가는 액션에는 싣지 않는지 확인한다
 */

import { call, put } from 'redux-saga/effects';

import actions from '../../actions';
import api from '../../api';
import request from '../../sagas/core/request';
import { updateGithubSyncToken } from '../../sagas/core/services/config';
import { createLocalId } from '../../utils/local-id';

jest.mock('../../api', () => ({
  __esModule: true,
  default: { updateConfig: jest.fn() },
}));

jest.mock('../../sagas/core/request', () => ({
  __esModule: true,
  default: jest.fn(),
}));

const TOKEN = 'github_pat_test0000000000000000';
const REQUEST_ID = 'local:1-0000';

describe('updateGithubSyncToken saga', () => {
  it('토큰은 설정 저장 요청에만 싣고, 성공하면 받은 설정을 넘긴다', () => {
    const saga = updateGithubSyncToken(TOKEN);

    expect(saga.next().value).toEqual(call(createLocalId));

    const started = saga.next(REQUEST_ID).value;
    expect(started).toEqual(put(actions.updateGithubSyncToken(REQUEST_ID)));
    expect(JSON.stringify(started)).not.toContain(TOKEN);

    expect(saga.next().value).toEqual(call(request, api.updateConfig, { githubSyncToken: TOKEN }));

    const config = { isGithubSyncTokenSet: true, isGithubSyncTokenFromEnvironment: false };
    expect(saga.next({ item: config }).value).toEqual(
      put(actions.updateGithubSyncToken.success(config, REQUEST_ID)),
    );
    expect(saga.next().done).toBe(true);
  });

  it('지우기는 null 을 보내고, 실패하면 오류를 넘긴다', () => {
    const saga = updateGithubSyncToken(null);
    saga.next();
    saga.next(REQUEST_ID);

    expect(saga.next().value).toEqual(call(request, api.updateConfig, { githubSyncToken: null }));

    const error = { message: 'GitHub token rejected' };
    expect(saga.throw(error).value).toEqual(
      put(actions.updateGithubSyncToken.failure(error, REQUEST_ID)),
    );
    expect(saga.next().done).toBe(true);
  });
});
