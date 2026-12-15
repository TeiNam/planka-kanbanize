/*!
 * GitHub 동기화 토큰 저장 saga 테스트
 * 토큰은 API 요청에만 싣고 리듀서·로거로 가는 액션에는 싣지 않는지 확인한다
 */

import { call, put } from 'redux-saga/effects';

import actions from '../../actions';
import api from '../../api';
import request from '../../sagas/core/request';
import { updateGithubSyncToken } from '../../sagas/core/services/config';

jest.mock('../../api', () => ({
  __esModule: true,
  default: { updateConfig: jest.fn() },
}));

jest.mock('../../sagas/core/request', () => ({
  __esModule: true,
  default: jest.fn(),
}));

const TOKEN = 'github_pat_test0000000000000000';

// 저장을 시작하는 액션에서 그 저장의 요청 번호를 읽는다
const startSaga = (token) => {
  const saga = updateGithubSyncToken(token);
  const started = saga.next().value;
  const requestId = started.type === 'PUT' ? started.payload.action.payload.requestId : undefined;

  return { saga, started, requestId };
};

describe('updateGithubSyncToken saga', () => {
  it('토큰은 설정 저장 요청에만 싣고, 성공하면 받은 설정을 같은 요청 번호로 넘긴다', () => {
    const { saga, started, requestId } = startSaga(TOKEN);

    expect(started).toEqual(put(actions.updateGithubSyncToken(requestId)));
    expect(JSON.stringify(started)).not.toContain(TOKEN);

    expect(saga.next().value).toEqual(call(request, api.updateConfig, { githubSyncToken: TOKEN }));

    const config = { isGithubSyncTokenSet: true, isGithubSyncTokenFromEnvironment: false };
    expect(saga.next({ item: config }).value).toEqual(
      put(actions.updateGithubSyncToken.success(config, requestId)),
    );
    expect(saga.next().done).toBe(true);
  });

  it('지우기는 null 을 보내고, 실패하면 오류를 같은 요청 번호로 넘긴다', () => {
    const { saga, requestId } = startSaga(null);

    expect(saga.next().value).toEqual(call(request, api.updateConfig, { githubSyncToken: null }));

    const error = { message: 'GitHub token rejected' };
    expect(saga.throw(error).value).toEqual(
      put(actions.updateGithubSyncToken.failure(error, requestId)),
    );
    expect(saga.next().done).toBe(true);
  });

  it('저장마다 다른 요청 번호를 받는다(시계가 뒤로 가도 겹치지 않게 시각에 기대지 않는다)', () => {
    const now = jest.spyOn(Date, 'now');

    try {
      // 시계를 두 번 되돌린다. 시각에 기댄 번호라면 앞 테스트가 남긴 상태와 상관없이 3·5번째가 겹친다
      const requestIds = [5000, 4000, 5000, 4000, 5000].map((timestamp) => {
        now.mockReturnValue(timestamp);
        return startSaga(TOKEN).requestId;
      });

      expect(new Set(requestIds).size).toBe(requestIds.length);
    } finally {
      now.mockRestore();
    }
  });
});
