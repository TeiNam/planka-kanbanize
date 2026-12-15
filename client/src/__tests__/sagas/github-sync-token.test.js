/*!
 * 프로젝트 GitHub 동기화 토큰 저장 saga 테스트
 * 토큰은 API 요청에만 싣고 리듀서·로거로 가는 액션에는 싣지 않는지 확인한다
 */

import { call, put } from 'redux-saga/effects';

import actions from '../../actions';
import api from '../../api';
import request from '../../sagas/core/request';
import { updateProjectGithubSyncToken } from '../../sagas/core/services/projects';

jest.mock('../../api', () => ({
  __esModule: true,
  default: { updateProjectGithubSyncToken: jest.fn(), deleteProjectGithubSyncToken: jest.fn() },
}));

jest.mock('../../sagas/core/request', () => ({
  __esModule: true,
  default: jest.fn(),
}));

// 프로젝트 사가가 함께 불러오는 이동·요청 모듈(i18n 을 끌어온다)은 이 테스트와 상관없다
jest.mock('../../sagas/core/services/router', () => ({
  __esModule: true,
  goToProject: jest.fn(),
  goToRoot: jest.fn(),
}));

jest.mock('../../sagas/core/requests', () => ({
  __esModule: true,
  default: {},
}));

const TOKEN = 'github_pat_test0000000000000000';

// 저장을 시작하는 액션에서 그 저장의 요청 번호를 읽는다
const startSaga = (token) => {
  const saga = updateProjectGithubSyncToken('p1', token);
  const started = saga.next().value;
  const requestId = started.type === 'PUT' ? started.payload.action.payload.requestId : undefined;

  return { saga, started, requestId };
};

describe('updateProjectGithubSyncToken saga', () => {
  it('토큰은 그 프로젝트의 저장 요청(PUT)에만 싣고, 성공하면 받은 프로젝트를 같은 요청 번호로 넘긴다', () => {
    const { saga, started, requestId } = startSaga(TOKEN);

    expect(started).toEqual(put(actions.updateProjectGithubSyncToken('p1', requestId)));
    expect(JSON.stringify(started)).not.toContain(TOKEN);

    expect(saga.next().value).toEqual(
      call(request, api.updateProjectGithubSyncToken, 'p1', { token: TOKEN }),
    );

    const project = { id: 'p1', isGithubSyncTokenSet: true };
    expect(saga.next({ item: project }).value).toEqual(
      put(actions.updateProjectGithubSyncToken.success(project, requestId)),
    );
    expect(saga.next().done).toBe(true);
  });

  it('지우기(null)는 DELETE 를 보내고, 실패하면 오류를 같은 요청 번호로 넘긴다', () => {
    const { saga, requestId } = startSaga(null);

    expect(saga.next().value).toEqual(call(request, api.deleteProjectGithubSyncToken, 'p1'));

    const error = { message: 'Not enough rights' };
    expect(saga.throw(error).value).toEqual(
      put(actions.updateProjectGithubSyncToken.failure(error, requestId)),
    );
    expect(saga.next().done).toBe(true);
  });

  it('저장마다 다른 요청 번호를 받는다(시계가 뒤로 가도 겹치지 않게 시각에 기대지 않는다)', () => {
    const now = jest.spyOn(Date, 'now');

    try {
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
