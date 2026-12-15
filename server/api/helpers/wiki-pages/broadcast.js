/*!
 * Copyright (c) 2024 PLANKA Software GmbH
 * Licensed under the Fair Use License: https://github.com/plankanban/planka/blob/master/LICENSE.md
 */

// 프로젝트 관련 사용자 각자의 user 룸으로 보낸다(캘린더 일정과 같은 방식). data 에 본문을 싣지 않는다.
module.exports = {
  inputs: {
    project: {
      type: 'ref',
      required: true,
    },
    event: {
      type: 'string',
      required: true,
    },
    data: {
      type: 'ref',
      required: true,
    },
    request: {
      type: 'ref',
    },
  },

  async fn(inputs) {
    const scoper = sails.helpers.projects.makeScoper.with({
      record: inputs.project,
    });
    const userIds = await scoper.getProjectRelatedUserIds();

    userIds.forEach((userId) => {
      sails.sockets.broadcast(`user:${userId}`, inputs.event, inputs.data, inputs.request);
    });
  },
};
