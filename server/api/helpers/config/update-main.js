/*!
 * Copyright (c) 2024 PLANKA Software GmbH
 * Licensed under the Fair Use License: https://github.com/plankanban/planka/blob/master/LICENSE.md
 */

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

  async fn(inputs) {
    const { values } = inputs;

    await Config.qm.updateOneMain(values);

    const isInstanceNameChanged = values.instanceName !== undefined;

    const [configRelatedUserIds, allUserIds] = await Promise.all([
      sails.helpers.users.getAllActiveIds(User.Roles.ADMIN),
      isInstanceNameChanged ? sails.helpers.users.getAllActiveIds(Object.values(User.Roles)) : [],
    ]);

    // 겹친 저장(다른 관리자가 그사이 바꿈)이 먼저 끝났을 수 있어, 알리기 바로 전에 지금 설정을 읽어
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

    // 표시 이름은 모든 사용자 화면(로고·탭 제목)에 바로 알린다
    const bootstrapChanges = { instanceName: config.instanceName };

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
