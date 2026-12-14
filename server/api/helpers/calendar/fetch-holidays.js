/*!
 * Copyright (c) 2024 PLANKA Software GmbH
 * Licensed under the Fair Use License: https://github.com/plankanban/planka/blob/master/LICENSE.md
 */

// 한국 공휴일 조회. 외부 API 대신 @hyunbinseo/holidays-kr(우주항공청 월력요항 기반 데이터)를 쓴다.
// 임시공휴일·선거일까지 포함되며, 새 발표는 패키지 업데이트로 들어온다(.github/dependabot.yml).

module.exports = {
  inputs: {
    year: {
      type: 'number',
      required: true,
    },
    month: {
      type: 'number',
      required: true,
    },
  },

  async fn({ year, month }) {
    // ESM 전용 패키지라 CommonJS 인 Sails 에서는 dynamic import 로 불러온다.
    // eslint-disable-next-line import/no-unresolved -- exports 전용 패키지는 eslint 의 node resolver 가 못 찾는다(런타임은 정상)
    const { getHolidayPreset } = await import('@hyunbinseo/holidays-kr');

    let preset;
    try {
      preset = await getHolidayPreset(String(year));
    } catch (error) {
      // 패키지에 아직 없는 연도(월력요항 발표 전 등)는 RangeError → 공휴일 없음
      if (error instanceof RangeError) {
        return [];
      }

      throw error;
    }

    const monthPrefix = `${year}-${String(month).padStart(2, '0')}-`;

    // { 'YYYY-MM-DD': [명칭, ...] } → [{ date, name }] (같은 날 공휴일이 둘이면 항목도 둘)
    return Object.entries(preset)
      .filter(([date]) => date.startsWith(monthPrefix))
      .flatMap(([date, names]) => names.map((name) => ({ date, name })));
  },
};
