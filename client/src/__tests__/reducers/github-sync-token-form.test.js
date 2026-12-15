/*!
 * 관리 화면 GitHub 탭의 토큰 저장 상태(github-sync-token-form) 리듀서 테스트
 */

import ActionTypes from '../../constants/ActionTypes';
import reducer from '../../reducers/ui/github-sync-token-form';

const INITIAL = { isSubmitting: false, error: null };

describe('githubSyncTokenForm 리듀서', () => {
  it('저장을 시작하면 제출 중으로 바꾸고 앞선 오류를 지운다', () => {
    const state = reducer(
      { isSubmitting: false, error: { message: 'GitHub token rejected' } },
      { type: ActionTypes.GITHUB_SYNC_TOKEN_UPDATE, payload: {} },
    );

    expect(state).toEqual({ isSubmitting: true, error: null });
  });

  it('실패하면 서버 오류를 남긴다', () => {
    const error = { message: 'GitHub token rejected' };

    const state = reducer(
      { isSubmitting: true, error: null },
      { type: ActionTypes.GITHUB_SYNC_TOKEN_UPDATE__FAILURE, payload: { error } },
    );

    expect(state).toEqual({ isSubmitting: false, error });
  });

  it('성공하거나 창을 닫으면 처음 상태로 돌아간다', () => {
    const failed = { isSubmitting: false, error: { message: 'GitHub unavailable' } };

    expect(
      reducer(
        { isSubmitting: true, error: null },
        { type: ActionTypes.GITHUB_SYNC_TOKEN_UPDATE__SUCCESS, payload: { config: {} } },
      ),
    ).toEqual(INITIAL);
    expect(reducer(failed, { type: ActionTypes.MODAL_CLOSE, payload: {} })).toEqual(INITIAL);
  });

  it('창을 닫은 뒤 늦게 온 실패는 다음에 열 때 남기지 않는다', () => {
    const closed = reducer(
      { isSubmitting: true, error: null },
      { type: ActionTypes.MODAL_CLOSE, payload: {} },
    );

    const state = reducer(closed, {
      type: ActionTypes.GITHUB_SYNC_TOKEN_UPDATE__FAILURE,
      payload: { error: { message: 'GitHub token rejected' } },
    });

    expect(state).toEqual(INITIAL);
  });
});
