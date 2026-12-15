/*!
 * Copyright (c) 2024 PLANKA Software GmbH
 * Licensed under the Fair Use License: https://github.com/plankanban/planka/blob/master/LICENSE.md
 */

const { encrypt } = require('../../../utils/secret-box');
const { GithubApiError, createGithubClient } = require('../../../utils/github-client');

// 넣은 GitHub 토큰이 통하는지 GitHub 에 묻는다. 거절(401·403)과 확인하지 못함(장애·한도·네트워크)을 나눠 알린다.
const checkGithubSyncToken = async (token) => {
  try {
    await createGithubClient({ token, proxyUrl: sails.config.custom.outgoingProxy }).checkToken();
    return null;
  } catch (error) {
    if (
      error instanceof GithubApiError &&
      !error.isRateLimited &&
      [401, 403].includes(error.status)
    ) {
      return 'githubSyncTokenRejected';
    }

    if (error instanceof GithubApiError || error.isNetworkError) {
      return 'githubUnavailable';
    }

    throw error;
  }
};

module.exports = {
  inputs: {
    values: {
      type: 'json',
      required: true,
    },
    actorUser: {
      type: 'ref',
      required: true,
    },
    request: {
      type: 'ref',
    },
  },

  exits: {
    githubSyncTokenRejected: {},
    githubUnavailable: {},
  },

  async fn(inputs) {
    // GitHub 토큰은 GitHub 확인을 거쳐 암호화해 저장한다(확인에 실패하면 아무것도 저장하지 않는다)
    const { githubSyncToken, ...otherValues } = inputs.values;
    const isGithubSyncTokenChanged = githubSyncToken !== undefined;

    if (githubSyncToken) {
      const tokenError = await checkGithubSyncToken(githubSyncToken);

      if (tokenError) {
        throw tokenError;
      }
    }

    const wasGithubSyncEnabled =
      isGithubSyncTokenChanged && !!(await sails.helpers.githubSync.getToken());

    const values = isGithubSyncTokenChanged
      ? {
          ...otherValues,
          githubSyncToken: githubSyncToken && encrypt(githubSyncToken, sails.config.session.secret),
        }
      : otherValues;

    const config = await Config.qm.updateOneMain(values);

    const configRelatedUserIds = await sails.helpers.users.getAllActiveIds(User.Roles.ADMIN);

    configRelatedUserIds.forEach((userId) => {
      sails.sockets.broadcast(
        `user:${userId}`,
        'configUpdate',
        {
          item: sails.helpers.config.presentOne(config),
        },
        inputs.request,
      );
    });

    // 바꾼 토큰은 재시작 없이 바로 쓴다. 켜짐·꺼짐이 바뀌면 모든 사용자 화면(카드의 이슈 표시·보드 연결)에 알린다.
    const isGithubSyncEnabled = !!githubSyncToken;

    if (isGithubSyncTokenChanged && isGithubSyncEnabled !== wasGithubSyncEnabled) {
      const userIds = await sails.helpers.users.getAllActiveIds(Object.values(User.Roles));

      userIds.forEach((userId) => {
        sails.sockets.broadcast(`user:${userId}`, 'bootstrapUpdate', {
          item: {
            isGithubSyncEnabled,
          },
        });
      });
    }

    const webhooks = await Webhook.qm.getAll();

    // TODO: with prevData?
    sails.helpers.utils.sendWebhooks.with({
      webhooks,
      event: Webhook.Events.CONFIG_UPDATE,
      buildData: () => ({
        item: sails.helpers.config.presentOne(config),
      }),
      user: inputs.actorUser,
    });

    return config;
  },
};
