/*!
 * Copyright (c) 2024 PLANKA Software GmbH
 * Licensed under the Fair Use License: https://github.com/plankanban/planka/blob/master/LICENSE.md
 */

/**
 * 프로젝트의 GitHub 동기화 토큰을 넣거나(GitHub 확인 뒤 암호화) 지운다(token: null).
 * 토큰 행을 먼저 쓰고 "토큰 있음" 표시를 나중에 바꾼다: 중간에 멈춰도 동기화는 토큰 행만 보므로 잘못 보내지 않는다.
 * 표시 변경은 기존 프로젝트 수정 경로(projectUpdate 소켓·웹훅)로 알린다. 토큰은 어디에도 싣지 않는다.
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
      // 원인(상태 코드·네트워크 오류 코드)만 남긴다. 메시지에 토큰은 없다
      sails.log.warn(`GitHub sync token check failed: ${error.message}`);
      return 'githubUnavailable';
    }

    throw error;
  }
};

module.exports = {
  inputs: {
    project: {
      type: 'ref',
      required: true,
    },
    // null 이면 지운다
    token: {
      type: 'string',
      allowNull: true,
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
    const { project, token } = inputs;

    if (token) {
      const tokenError = await checkGithubSyncToken(token);

      if (tokenError) {
        throw tokenError;
      }

      await ProjectGithubSyncToken.qm.upsertOne(
        project.id,
        encrypt(token, sails.config.session.secret),
      );
    } else {
      await ProjectGithubSyncToken.qm.deleteOneByProjectId(project.id);
    }

    // GitHub 확인 동안 다른 PUT·DELETE 가 끝났을 수 있어, 쥐고 있던 프로젝트 대신 지금 행과 프로젝트를 다시 읽는다
    const [storedToken, currentProject] = await Promise.all([
      ProjectGithubSyncToken.qm.getOneByProjectId(project.id),
      Project.qm.getOneById(project.id),
    ]);

    if (!currentProject) {
      return project;
    }

    const isGithubSyncTokenSet = !!storedToken;

    if (currentProject.isGithubSyncTokenSet === isGithubSyncTokenSet) {
      return currentProject;
    }

    return sails.helpers.projects.updateOne.with({
      record: currentProject,
      values: { isGithubSyncTokenSet },
      actorUser: inputs.actorUser,
      request: inputs.request,
    });
  },
};
