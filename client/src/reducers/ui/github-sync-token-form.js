/*!
 * Copyright (c) 2024 PLANKA Software GmbH
 * Licensed under the Fair Use License: https://github.com/plankanban/planka/blob/master/LICENSE.md
 */

import ActionTypes from '../../constants/ActionTypes';

// 관리 화면 GitHub 탭의 토큰 저장 상태와 서버 오류(토큰 값은 담지 않는다)
const initialState = {
  isSubmitting: false,
  error: null,
};

// eslint-disable-next-line default-param-last
export default (state = initialState, { type, payload }) => {
  switch (type) {
    case ActionTypes.GITHUB_SYNC_TOKEN_UPDATE:
      return {
        isSubmitting: true,
        error: null,
      };
    case ActionTypes.GITHUB_SYNC_TOKEN_UPDATE__SUCCESS:
    case ActionTypes.MODAL_CLOSE:
      return initialState;
    case ActionTypes.GITHUB_SYNC_TOKEN_UPDATE__FAILURE:
      // 창을 닫아(처음 상태로) 기다리지 않던 실패는 다음에 열 때 남기지 않는다
      if (!state.isSubmitting) {
        return state;
      }

      return {
        isSubmitting: false,
        error: payload.error,
      };
    default:
      return state;
  }
};
