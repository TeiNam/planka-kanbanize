/*!
 * Copyright (c) 2024 PLANKA Software GmbH
 * Licensed under the Fair Use License: https://github.com/plankanban/planka/blob/master/LICENSE.md
 */

import ActionTypes from '../../constants/ActionTypes';

// 프로젝트 설정 GitHub 탭의 토큰 저장 상태와 서버 오류(토큰 값은 담지 않는다)
const initialState = {
  requestId: null,
  isSubmitting: false,
  error: null,
};

// eslint-disable-next-line default-param-last
export default (state = initialState, { type, payload }) => {
  switch (type) {
    case ActionTypes.GITHUB_SYNC_TOKEN_UPDATE:
      return {
        requestId: payload.requestId,
        isSubmitting: true,
        error: null,
      };
    // 창을 열거나 닫으면 처음 상태로 둔다(뒤로가기는 MODAL_CLOSE 없이 창을 닫으므로 여는 쪽에서도 비운다)
    case ActionTypes.MODAL_OPEN:
    case ActionTypes.MODAL_CLOSE:
      return initialState;
    // 지금 기다리는 요청의 결과만 받는다. 창을 닫았거나(처음 상태) 그 뒤 다시 보낸 요청이 있으면 늦게 온 앞 요청의
    // 결과는 버린다(설정 자체는 Project 모델이 성공 응답으로 바꾼다)
    case ActionTypes.GITHUB_SYNC_TOKEN_UPDATE__SUCCESS:
      return payload.requestId === state.requestId ? initialState : state;
    case ActionTypes.GITHUB_SYNC_TOKEN_UPDATE__FAILURE:
      return payload.requestId === state.requestId
        ? { ...initialState, error: payload.error }
        : state;
    default:
      return state;
  }
};
