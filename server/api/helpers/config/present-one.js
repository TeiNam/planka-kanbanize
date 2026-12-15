/*!
 * Copyright (c) 2024 PLANKA Software GmbH
 * Licensed under the Fair Use License: https://github.com/plankanban/planka/blob/master/LICENSE.md
 */

const { decrypt } = require('../../../utils/secret-box');

module.exports = {
  sync: true,

  inputs: {
    record: {
      type: 'ref',
      required: true,
    },
  },

  fn(inputs) {
    // 토큰은 암호문도 내보내지 않고 설정 여부만 알린다. 풀 수 없는 값(SECRET_KEY 가 바뀜)은 없는 것으로 보여 다시 넣게 한다.
    const { githubSyncToken, ...record } = inputs.record;
    const isGithubSyncTokenFromEnvironment = !!sails.config.custom.githubSyncToken;
    const githubSyncTokenState = {
      isGithubSyncTokenSet:
        isGithubSyncTokenFromEnvironment ||
        (!!githubSyncToken && decrypt(githubSyncToken, sails.config.session.secret) !== null),
      isGithubSyncTokenFromEnvironment,
    };

    if (sails.config.custom.smtpHost) {
      return { ..._.omit(record, Config.SMTP_FIELD_NAMES), ...githubSyncTokenState };
    }

    if (record.smtpPassword) {
      return { ..._.omit(record, 'smtpPassword'), ...githubSyncTokenState };
    }

    return { ...record, ...githubSyncTokenState };
  },
};
