/*!
 * Copyright (c) 2024 PLANKA Software GmbH
 * Licensed under the Fair Use License: https://github.com/plankanban/planka/blob/master/LICENSE.md
 */

// 목록·소켓용 요약(본문 없음)
const SUMMARY_FIELDS = [
  'id',
  'projectId',
  'parentId',
  'type',
  'title',
  'othersPermission',
  'position',
  'version',
  'isArchived',
  'archivedAt',
  'creatorUserId',
  'createdAt',
  'updatedAt',
];

module.exports = {
  sync: true,

  inputs: {
    record: {
      type: 'ref',
      required: true,
    },
  },

  fn(inputs) {
    return _.pick(inputs.record, SUMMARY_FIELDS);
  },
};
