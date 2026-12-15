/*!
 * Copyright (c) 2024 PLANKA Software GmbH
 * Licensed under the Fair Use License: https://github.com/plankanban/planka/blob/master/LICENSE.md
 */

import ActionTypes from '../../constants/ActionTypes';

// 전체·프로젝트 캘린더의 기간 조회 상태. 카드 레코드는 ORM 에 넣지 않고 화면에 필요한 필드만 둔다
// (리스트·라벨이 없는 반쪽 카드가 보드 화면 선택자에 섞이지 않게). 늦은 응답은 saga 가 이미 버린다.
const initialState = {
  params: null, // 마지막 조회 조건 — 소켓이 다시 연결되면 이것으로 다시 받는다
  isFetching: false,
  error: null,
  dueCards: [], // { id, name, dueDate, boardId, boardName, projectId }
};

// 보드 이름은 전체 캘린더의 "프로젝트 / 보드" 표식에 쓴다. 응답의 included.boards 를 그대로 믿지 않고 없으면 비워 둔다.
const toDueCards = (cards, boards) => {
  const boardById = Object.fromEntries(boards.map((board) => [board.id, board]));

  return cards.map(({ id, name, dueDate, boardId }) => ({
    id,
    name,
    dueDate,
    boardId,
    boardName: boardById[boardId]?.name,
    projectId: boardById[boardId]?.projectId,
  }));
};

// eslint-disable-next-line default-param-last
export default (state = initialState, { type, payload }) => {
  switch (type) {
    // 받는 중에도 보이던 마감일은 둔다(그리드를 비우지 않는다)
    case ActionTypes.CALENDAR_FETCH:
      return {
        ...state,
        params: payload.params,
        isFetching: true,
        error: null,
      };
    case ActionTypes.CALENDAR_FETCH__SUCCESS:
      return {
        ...state,
        isFetching: false,
        error: null,
        dueCards: toDueCards(payload.items, payload.included.boards),
      };
    case ActionTypes.CALENDAR_FETCH__FAILURE:
      return {
        ...state,
        isFetching: false,
        error: payload.error,
      };
    default:
      return state;
  }
};
