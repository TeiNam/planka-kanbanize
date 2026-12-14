/*!
 * Copyright (c) 2024 PLANKA Software GmbH
 * Licensed under the Fair Use License: https://github.com/plankanban/planka/blob/master/LICENSE.md
 */

import { format, parseISO } from 'date-fns';

// 차트 색상 토큰. DESIGN.md 팔레트에서 파생했고 dataviz 팔레트 검증기로 대비·색각이상 구분을 확인했다.
export const ChartColors = {
  INK: '#111111',
  INK_SECONDARY: '#4d4d4d',
  GRID: '#ebe8e2',
  AXIS: '#c9c4ba',
  SURFACE: '#ffffff',
  SERIES: '#84634b',
};

// 순서형 토프 램프(밝음 → 어두움). 워크플로 단계처럼 순서가 있는 범주에만 쓴다.
export const ORDINAL_RAMP = [
  '#d1ae94',
  '#bd9b81',
  '#aa886e',
  '#96755d',
  '#84634b',
  '#71523a',
  '#5f412a',
  '#4e311a',
  '#3d2109',
];

// 상태 색상은 WIP 에이징 전용이다. 색만으로 뜻을 전하지 않도록 항상 라벨과 함께 쓴다.
export const StatusColors = {
  GOOD: '#3f8f5f',
  WARNING: '#d9a520',
  CRITICAL: '#9b1c1c',
};

export const AXIS_TICK = { fill: ChartColors.INK_SECONDARY, fontSize: 11 };
export const AXIS_LINE = { stroke: ChartColors.AXIS };
export const REFERENCE_DASH = '6 4';

// count 개 단계를 램프 양 끝까지 고르게 뽑는다. 단계 수가 달라도 처음과 끝의 대비는 유지된다.
// shortcut: 10단계 이상이면 이웃 색이 겹친다(띠 사이 흰 간격과 범례로만 구분). 그런 보드가 생기면 단계를 묶는다.
export const getOrdinalColors = (count) => {
  if (count === 1) {
    return [ChartColors.SERIES];
  }

  const lastIndex = ORDINAL_RAMP.length - 1;

  return Array.from(
    { length: count },
    (_, index) => ORDINAL_RAMP[Math.round((index * lastIndex) / (count - 1))],
  );
};

// 서버 날짜 문자열(yyyy-MM-dd)을 로컬 날짜로 읽어 축 눈금용 짧은 형식으로 만든다.
export const formatShortDate = (value) => format(parseISO(value), 'M/d');
