/*!
 * Copyright (c) 2024 PLANKA Software GmbH
 * Licensed under the Fair Use License: https://github.com/plankanban/planka/blob/master/LICENSE.md
 */

import ActionTypes from '../../constants/ActionTypes';

// 보드 설정 GitHub 탭의 제출 상태와 서버 오류
const initialState = {
  isSubmitting: false,
  error: null,
};

// eslint-disable-next-line default-param-last
export default (state = initialState, { type, payload }) => {
  switch (type) {
    case ActionTypes.BOARD_GITHUB_LINK:
    case ActionTypes.BOARD_GITHUB_UNLINK:
      return {
        isSubmitting: true,
        error: null,
      };
    case ActionTypes.BOARD_GITHUB_LINK__SUCCESS:
    case ActionTypes.BOARD_GITHUB_UNLINK__SUCCESS:
    case ActionTypes.MODAL_CLOSE:
      return initialState;
    case ActionTypes.BOARD_GITHUB_LINK__FAILURE:
    case ActionTypes.BOARD_GITHUB_UNLINK__FAILURE:
      return {
        isSubmitting: false,
        error: payload.error,
      };
    default:
      return state;
  }
};
