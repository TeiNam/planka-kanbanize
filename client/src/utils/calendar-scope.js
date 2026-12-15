/*!
 * Copyright (c) 2024 PLANKA Software GmbH
 * Licensed under the Fair Use License: https://github.com/plankanban/planka/blob/master/LICENSE.md
 */

// 전체 캘린더에서 고른 프로젝트를 브라우저에 기억하고, 화면 범위로 마감일을 거른다.

const getStorageKey = (userId) => `calendar:project-selection:${userId}`;

// { [projectId]: boolean } — 프로젝트마다 켬/끔만 기억한다. 저장소 내용은 믿지 않고 참·거짓 값만 받는다.
// 저장소가 막혔거나(사생활 보호 모드 등) 내용이 깨졌으면 기억이 없는 것으로 본다.
export const loadProjectSelection = (userId) => {
  let parsed;
  try {
    parsed = JSON.parse(window.localStorage.getItem(getStorageKey(userId)));
  } catch {
    return {};
  }

  if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
    return {};
  }

  return Object.fromEntries(
    Object.entries(parsed).filter(([, isSelected]) => typeof isSelected === 'boolean'),
  );
};

// 기억은 편의 기능이라 저장에 실패해도(용량 초과·막힌 저장소) 화면은 그대로 쓴다. 이번 방문 동안은 화면 상태가 선택을 들고 있다.
export const saveProjectSelection = (userId, selection) => {
  try {
    window.localStorage.setItem(getStorageKey(userId), JSON.stringify(selection));
  } catch {
    // 저장하지 못해도 다음 방문에 기본 선택(숨김 아닌 프로젝트 전부)으로 돌아갈 뿐이다
  }
};

// 기억이 없는 프로젝트는 숨김이 아니면 켜진다(새로 볼 수 있게 된 프로젝트가 자동으로 들어온다).
// 목록(지금 볼 수 있는 프로젝트)에 없는 id 의 기억은 쓰지 않는다. 결과는 목록 순서를 따른다.
export const resolveSelectedProjectIds = (projects, selection) =>
  projects.filter(({ id, isHidden }) => selection[id] ?? !isHidden).map(({ id }) => id);

// 마감일을 이 화면 범위로 다시 거른다. ui.calendar 를 화면들이 함께 쓰므로, 화면을 옮긴 직후 앞 화면 결과가 섞이지 않게 한다.
export const filterDueCardsInScope = (dueCards, { projectIds, boardIds }) => {
  const projectIdSet = projectIds && new Set(projectIds);
  const boardIdSet = boardIds && new Set(boardIds);

  return dueCards.filter(
    ({ projectId, boardId }) =>
      (!projectIdSet || projectIdSet.has(projectId)) && (!boardIdSet || boardIdSet.has(boardId)),
  );
};
