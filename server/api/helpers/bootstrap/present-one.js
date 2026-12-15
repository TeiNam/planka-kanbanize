/*!
 * Copyright (c) 2024 PLANKA Software GmbH
 * Licensed under the Fair Use License: https://github.com/plankanban/planka/blob/master/LICENSE.md
 */

module.exports = {
  sync: true,

  inputs: {
    internalConfig: {
      type: 'ref',
      required: true,
    },
    config: {
      type: 'ref',
    },
    oidc: {
      type: 'ref',
    },
    user: {
      type: 'ref',
    },
    isGithubSyncEnabled: {
      type: 'boolean',
    },
  },

  fn(inputs) {
    const data = {
      // 로그인 화면도 쓰는 공개 값
      instanceName: inputs.config ? inputs.config.instanceName : null,
      oidc: inputs.oidc,
      termsLanguages: sails.hooks.terms.getLanguages(),
      version: sails.config.custom.version,
    };

    if (inputs.user) {
      data.isGithubSyncEnabled = !!inputs.isGithubSyncEnabled;
    }

    if (inputs.user && inputs.user.role === User.Roles.ADMIN) {
      Object.assign(data, {
        activeUsersLimit: inputs.internalConfig.activeUsersLimit,
        customerPanelUrl: sails.config.custom.customerPanelUrl,
      });
    }

    if (sails.config.custom.demoMode) {
      data.isDemoMode = true;
    }

    return data;
  },
};
