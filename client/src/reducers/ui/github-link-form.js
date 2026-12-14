/*!
 * Copyright (c) 2024 PLANKA Software GmbH
 * Licensed under the Fair Use License: https://github.com/plankanban/planka/blob/master/LICENSE.md
 */

import ActionTypes from '../../constants/ActionTypes';

// 보드 설정 GitHub 탭의 제출 상태와 서버 오류. 요청을 낸 보드를 기억해 다른 보드의 늦은 응답을 무시한다.
const initialState = {
  boardId: null,
  isSubmitting: false,
  error: null,
};

// eslint-disable-next-line default-param-last
export default (state = initialState, { type, payload }) => {
  switch (type) {
    case ActionTypes.BOARD_GITHUB_LINK:
    case ActionTypes.BOARD_GITHUB_UNLINK:
      return {
        boardId: payload.id,
        isSubmitting: true,
        error: null,
      };
    case ActionTypes.BOARD_GITHUB_LINK__SUCCESS:
    case ActionTypes.BOARD_GITHUB_UNLINK__SUCCESS:
      return payload.board.id === state.boardId ? initialState : state;
    case ActionTypes.MODAL_CLOSE:
      return initialState;
    case ActionTypes.BOARD_GITHUB_LINK__FAILURE:
    case ActionTypes.BOARD_GITHUB_UNLINK__FAILURE:
      if (payload.id !== state.boardId) {
        return state;
      }

      return {
        ...state,
        isSubmitting: false,
        error: payload.error,
      };
    default:
      return state;
  }
};
