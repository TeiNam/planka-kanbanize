/*!
 * 관리 화면 GitHub 탭의 토큰 저장 상태(github-sync-token-form) 리듀서 테스트
 */

import ActionTypes from '../../constants/ActionTypes';
import actions from '../../actions';
import reducer from '../../reducers/ui/github-sync-token-form';

const INITIAL = { requestId: null, isSubmitting: false, error: null };
const MODAL_CLOSE = { type: ActionTypes.MODAL_CLOSE, payload: {} };
const MODAL_OPEN = {
  type: ActionTypes.MODAL_OPEN,
  payload: { type: 'ADMINISTRATION', params: {} },
};

const submit = (state, requestId) =>
  reducer(state, actions.updateProjectGithubSyncToken('p1', requestId));

describe('githubSyncTokenForm 리듀서', () => {
  it('저장을 시작하면 그 요청으로 제출 중이 되고 앞선 오류를 지운다', () => {
    const state = submit({ ...INITIAL, error: { message: 'GitHub token rejected' } }, 'a');

    expect(state).toEqual({ requestId: 'a', isSubmitting: true, error: null });
  });

  it('실패하면 서버 오류를 남긴다', () => {
    const error = { message: 'GitHub token rejected' };

    const state = reducer(
      submit(INITIAL, 'a'),
      actions.updateProjectGithubSyncToken.failure(error, 'a'),
    );

    expect(state).toEqual({ ...INITIAL, error });
  });

  it('성공하거나 창을 닫으면 처음 상태로 돌아간다', () => {
    const failed = { ...INITIAL, error: { message: 'GitHub unavailable' } };

    expect(
      reducer(submit(INITIAL, 'a'), actions.updateProjectGithubSyncToken.success({}, 'a')),
    ).toEqual(INITIAL);
    expect(reducer(failed, MODAL_CLOSE)).toEqual(INITIAL);
  });

  it('창을 닫은 뒤 늦게 온 실패는 다음에 열 때 남기지 않는다', () => {
    const closed = reducer(submit(INITIAL, 'a'), MODAL_CLOSE);

    const state = reducer(
      closed,
      actions.updateProjectGithubSyncToken.failure({ message: 'GitHub token rejected' }, 'a'),
    );

    expect(state).toEqual(INITIAL);
  });

  it('다시 열어 보낸 저장이 도는 중에 늦게 온 앞 저장의 실패·성공은 그 저장의 상태를 바꾸지 않는다', () => {
    const resubmitted = submit(reducer(submit(INITIAL, 'a'), MODAL_CLOSE), 'b');

    expect(
      reducer(
        resubmitted,
        actions.updateProjectGithubSyncToken.failure({ message: 'GitHub token rejected' }, 'a'),
      ),
    ).toEqual(resubmitted);
    expect(reducer(resubmitted, actions.updateProjectGithubSyncToken.success({}, 'a'))).toEqual(
      resubmitted,
    );
  });

  // 브라우저 뒤로가기는 MODAL_CLOSE 없이 모달을 닫는다(라우터 이동이 modal 을 비운다)
  it('뒤로가기로 닫혔다가 다시 열면 처음 상태이고, 늦게 온 앞 저장의 결과는 남지 않는다', () => {
    const reopened = reducer(submit(INITIAL, 'a'), MODAL_OPEN);

    expect(reopened).toEqual(INITIAL);
    expect(
      reducer(
        reopened,
        actions.updateProjectGithubSyncToken.failure({ message: 'GitHub token rejected' }, 'a'),
      ),
    ).toEqual(INITIAL);
  });
});
