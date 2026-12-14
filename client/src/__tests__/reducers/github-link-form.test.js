/*!
 * 보드 GitHub 연결 폼 UI 상태 리듀서 테스트
 */

import reducer from '../../reducers/ui/github-link-form';
import actions from '../../actions';
import ActionTypes from '../../constants/ActionTypes';

const INITIAL_STATE = { boardId: null, isSubmitting: false, error: null };
const ERROR = { message: 'Repository not accessible' };

describe('github-link-form reducer', () => {
  it('LINK → 그 보드로 isSubmitting true, error null', () => {
    const state = reducer(
      { boardId: '1', isSubmitting: false, error: ERROR },
      actions.linkBoardToGithub('1'),
    );

    expect(state).toEqual({ boardId: '1', isSubmitting: true, error: null });
  });

  it('UNLINK → isSubmitting true', () => {
    const state = reducer(undefined, actions.unlinkBoardFromGithub('1'));

    expect(state.isSubmitting).toBe(true);
  });

  it('LINK__FAILURE → isSubmitting false, error 보관', () => {
    const submitting = reducer(undefined, actions.linkBoardToGithub('1'));
    const state = reducer(submitting, actions.linkBoardToGithub.failure('1', ERROR));

    expect(state).toEqual({ boardId: '1', isSubmitting: false, error: ERROR });
  });

  it('다른 보드 요청의 늦은 실패·성공은 지금 보드의 제출 상태를 바꾸지 않는다', () => {
    const submitting = reducer(undefined, actions.linkBoardToGithub('2'));

    expect(reducer(submitting, actions.linkBoardToGithub.failure('1', ERROR))).toBe(submitting);
    expect(reducer(submitting, actions.unlinkBoardFromGithub.failure('1', ERROR))).toBe(submitting);
    expect(reducer(submitting, actions.linkBoardToGithub.success({ id: '1' }))).toBe(submitting);
  });

  it('LINK__SUCCESS·UNLINK__SUCCESS → 초기 상태', () => {
    const failed = { boardId: '1', isSubmitting: false, error: ERROR };

    expect(reducer(failed, actions.linkBoardToGithub.success({ id: '1' }))).toEqual(INITIAL_STATE);
    expect(reducer(failed, actions.unlinkBoardFromGithub.success({ id: '1' }))).toEqual(
      INITIAL_STATE,
    );
  });

  it('MODAL_CLOSE → 초기 상태 (다른 보드 설정에 이전 오류가 남지 않게)', () => {
    const state = reducer(
      { boardId: '1', isSubmitting: false, error: ERROR },
      { type: ActionTypes.MODAL_CLOSE },
    );

    expect(state).toEqual(INITIAL_STATE);
  });

  it('관계없는 액션은 상태를 그대로 둔다', () => {
    const failed = { boardId: '1', isSubmitting: false, error: ERROR };

    expect(reducer(failed, { type: 'UNRELATED' })).toBe(failed);
  });
});
