/*!
 * Copyright (c) 2024 PLANKA Software GmbH
 * Licensed under the Fair Use License: https://github.com/plankanban/planka/blob/master/LICENSE.md
 */

/**
 * 공휴일을 외부 API 대신 내장 라이브러리(@hyunbinseo/holidays-kr)에서 가져오게 되면서
 * project 의 holiday_api_endpoint / holiday_api_key 를 제거한다. 저장돼 있던 주소·키는 함께 삭제된다.
 *
 * down 은 컬럼만 되살린다(지워진 값은 복구되지 않음).
 */

module.exports.up = (knex) =>
  knex.schema.alterTable('project', (table) => {
    table.dropColumn('holiday_api_endpoint');
    table.dropColumn('holiday_api_key');
  });

module.exports.down = (knex) =>
  knex.schema.alterTable('project', (table) => {
    table.text('holiday_api_endpoint');
    table.text('holiday_api_key');
  });
