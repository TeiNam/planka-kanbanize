/*!
 * Copyright (c) 2024 PLANKA Software GmbH
 * Licensed under the Fair Use License: https://github.com/plankanban/planka/blob/master/LICENSE.md
 */

// 캘린더에서 보드·프로젝트를 구분하는 범주 색(고정 순서 8색).
// dataviz 기준 범주형 팔레트의 색상·순서를 두고 HSL 채도만 DESIGN.md 상한(80%) 아래 78% 로 낮췄다.
// validate_palette.js --mode light(흰 바탕): 인접 쌍 CVD ΔE 9.8 · 일반 시각 ΔE 19.5 로 통과.
// 주황·노랑·분홍은 흰 바탕 대비 3:1 미만(WARN)이라 색 표식 옆에 늘 이름 글자와 aria-label 을 둔다.
// shortcut: 8색을 모든 쌍으로 비교하면 비슷한 색이 있다(주황↔빨강·노랑). 색은 보조 단서이고 이름이 주 단서다.
// 한 칸에 보드가 4개 넘게 자주 섞여 헷갈린다는 말이 나오면 무늬·글자 표식을 더한다.
export const CALENDAR_SERIES_COLORS = [
  '#257de0', // 파랑
  '#e7763d', // 주황
  '#14a488', // 청록
  '#d79c1b', // 노랑
  '#ee7fac', // 분홍
  '#0f7b21', // 초록
  '#6a4ce2', // 보라
  '#e9494a', // 빨강
];

// 팔레트를 넘는 보드·프로젝트는 새 색을 만들지 않고 DESIGN.md 의 중립 회색으로 둔다
export const CALENDAR_FALLBACK_COLOR = '#808080';

// 필터를 거치기 전 전체 목록의 순서로 색을 매긴다. 그래서 필터를 바꿔도 남은 것의 색이 바뀌지 않는다.
export const assignSeriesColors = (ids) =>
  ids.reduce(
    (result, id, index) => ({
      ...result,
      [id]: CALENDAR_SERIES_COLORS[index] || CALENDAR_FALLBACK_COLOR,
    }),
    {},
  );
