/*!
 * Copyright (c) 2024 PLANKA Software GmbH
 * Licensed under the Fair Use License: https://github.com/plankanban/planka/blob/master/LICENSE.md
 */

/**
 * @swagger
 * /projects/{id}/github-sync-token:
 *   put:
 *     summary: Set the project's GitHub sync token
 *     description: Sets the GitHub token used to sync issues for the project's boards (fine-grained PAT with Issues read/write and Metadata read). Checked with GitHub, then stored encrypted and never returned. Requires project manager rights. Rejected in production while SECRET_KEY is the published example value.
 *     tags:
 *       - Projects
 *     operationId: updateProjectGithubSyncToken
 *     parameters:
 *       - name: id
 *         in: path
 *         required: true
 *         description: ID of the project
 *         schema:
 *           type: string
 *           example: "1357158568008091264"
 *     requestBody:
 *       required: true
 *       content:
 *         application/json:
 *           schema:
 *             type: object
 *             required:
 *               - token
 *             properties:
 *               token:
 *                 type: string
 *                 description: GitHub token
 *                 example: github_pat_11AAAAAAA0abcdefghijklmnopqrstuvwxyz
 *     responses:
 *       200:
 *         description: Token saved
 *         content:
 *           application/json:
 *             schema:
 *               type: object
 *               required:
 *                 - item
 *               properties:
 *                 item:
 *                   $ref: '#/components/schemas/Project'
 *       400:
 *         $ref: '#/components/responses/ValidationError'
 *       401:
 *         $ref: '#/components/responses/Unauthorized'
 *       403:
 *         $ref: '#/components/responses/Forbidden'
 *       404:
 *         $ref: '#/components/responses/NotFound'
 *       409:
 *         description: SECRET_KEY is the published example value in production (the stored token could be decrypted from a database backup)
 *       422:
 *         description: Invalid GitHub token, rejected by GitHub, or GitHub could not be reached to check it
 */

const { idInput } = require('../../../utils/inputs');
const { isPublishedSecret } = require('../../../utils/secret-box');
const { getManagedProject } = require('../../../utils/project-github-sync-token');

// GitHub 토큰 모양(classic ghp_…, fine-grained github_pat_…). inputs 규칙으로 걸면 오류에 넣은 값이 되돌아가 코드에서 본다.
const GITHUB_TOKEN_REGEX = /^[A-Za-z0-9_]{20,255}$/;

const Errors = {
  INVALID_GITHUB_SYNC_TOKEN: {
    invalidGithubSyncToken: 'Invalid GitHub token',
  },
  SECRET_KEY_IS_DEFAULT: {
    secretKeyIsDefault: 'Secret key is the default',
  },
  GITHUB_SYNC_TOKEN_REJECTED: {
    githubSyncTokenRejected: 'GitHub token rejected',
  },
  GITHUB_UNAVAILABLE: {
    githubUnavailable: 'GitHub unavailable',
  },
};

module.exports = {
  inputs: {
    id: {
      ...idInput,
      required: true,
    },
    token: {
      type: 'string',
      required: true,
    },
  },

  exits: {
    projectNotFound: {
      responseType: 'notFound',
    },
    notEnoughRights: {
      responseType: 'forbidden',
    },
    invalidGithubSyncToken: {
      responseType: 'unprocessableEntity',
    },
    secretKeyIsDefault: {
      responseType: 'conflict',
    },
    githubSyncTokenRejected: {
      responseType: 'unprocessableEntity',
    },
    githubUnavailable: {
      responseType: 'unprocessableEntity',
    },
  },

  async fn(inputs) {
    const { currentUser } = this.req;

    const project = await getManagedProject(inputs.id, currentUser);

    if (!GITHUB_TOKEN_REGEX.test(inputs.token)) {
      throw Errors.INVALID_GITHUB_SYNC_TOKEN;
    }

    // SECRET_KEY 가 공개된 예시 값이면 DB 백업만 가진 사람도 토큰을 풀 수 있어 운영에서는 넣지 못한다(지우기는 된다)
    if (
      sails.config.environment === 'production' &&
      isPublishedSecret(sails.config.session.secret)
    ) {
      throw Errors.SECRET_KEY_IS_DEFAULT;
    }

    const updatedProject = await sails.helpers.projects.updateGithubSyncToken
      .with({
        project,
        token: inputs.token,
        actorUser: currentUser,
        request: this.req,
      })
      .intercept('githubSyncTokenRejected', () => Errors.GITHUB_SYNC_TOKEN_REJECTED)
      .intercept('githubUnavailable', () => Errors.GITHUB_UNAVAILABLE);

    return {
      item: updatedProject,
    };
  },
};
