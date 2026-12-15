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

    const values = isGithubSyncTokenChanged
      ? {
          ...otherValues,
          githubSyncToken: githubSyncToken && encrypt(githubSyncToken, sails.config.session.secret),
        }
      : otherValues;

    await Config.qm.updateOneMain(values);

    const isInstanceNameChanged = otherValues.instanceName !== undefined;

    const [configRelatedUserIds, allUserIds] = await Promise.all([
      sails.helpers.users.getAllActiveIds(User.Roles.ADMIN),
      isGithubSyncTokenChanged || isInstanceNameChanged
        ? sails.helpers.users.getAllActiveIds(Object.values(User.Roles))
        : [],
    ]);

    // 겹친 저장(다른 관리자가 그사이 토큰을 지우거나 바꿈)이 먼저 끝났을 수 있어, 알리기 바로 전에 지금 설정을 읽어
    // 알림·웹훅·응답에 쓴다. 읽은 뒤 알릴 때까지 기다리는 일이 없어야 마지막 알림이 지금 상태를 갖는다.
    const config = await Config.qm.getOneMain();
    const presentedConfig = sails.helpers.config.presentOne(config);

    configRelatedUserIds.forEach((userId) => {
      sails.sockets.broadcast(
        `user:${userId}`,
        'configUpdate',
        {
          item: presentedConfig,
        },
        inputs.request,
      );
    });

    // 바꾼 토큰은 재시작 없이 바로 쓴다. 바꿀 때마다 지금 켜짐·꺼짐을 모든 사용자 화면(카드의 이슈 표시·보드 연결)에 알린다.
    // 표시 이름도 모든 사용자 화면(로고·탭 제목)에 바로 알린다. 바뀐 것만 보낸다.
    const bootstrapChanges = {
      ...(isGithubSyncTokenChanged && {
        isGithubSyncEnabled: presentedConfig.isGithubSyncTokenSet,
      }),
      ...(isInstanceNameChanged && { instanceName: config.instanceName }),
    };

    allUserIds.forEach((userId) => {
      sails.sockets.broadcast(`user:${userId}`, 'bootstrapUpdate', {
        item: bootstrapChanges,
      });
    });

    const webhooks = await Webhook.qm.getAll();

    // TODO: with prevData?
    sails.helpers.utils.sendWebhooks.with({
      webhooks,
      event: Webhook.Events.CONFIG_UPDATE,
      buildData: () => ({
        item: presentedConfig,
      }),
      user: inputs.actorUser,
    });

    return config;
  },
};
