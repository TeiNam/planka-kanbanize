/*!
 * Copyright (c) 2024 PLANKA Software GmbH
 * Licensed under the Fair Use License: https://github.com/plankanban/planka/blob/master/LICENSE.md
 */

/**
 * @swagger
 * /config:
 *   patch:
 *     summary: Update application configuration
 *     description: Updates the application configuration. Requires admin privileges.
 *     tags:
 *       - Config
 *     operationId: updateConfig
 *     requestBody:
 *       required: true
 *       content:
 *         application/json:
 *           schema:
 *             type: object
 *             properties:
 *               instanceName:
 *                 type: string
 *                 maxLength: 32
 *                 nullable: true
 *                 description: Name shown in the top-left logo, on the login screen and in the browser tab. Surrounding spaces are trimmed; null or blank clears it (PLANKA is shown)
 *                 example: My Team
 *               smtpHost:
 *                 type: string
 *                 maxLength: 256
 *                 nullable: true
 *                 description: Hostname or IP address of the SMTP server
 *                 example: smtp.example.com
 *               smtpPort:
 *                 type: number
 *                 minimum: 0
 *                 maximum: 65535
 *                 nullable: true
 *                 description: Port number of the SMTP server
 *                 example: 587
 *               smtpName:
 *                 type: string
 *                 maxLength: 256
 *                 nullable: true
 *                 description: Client hostname used in the EHLO command for SMTP
 *                 example: localhost
 *               smtpSecure:
 *                 type: boolean
 *                 description: Whether to use a secure connection for SMTP
 *                 example: false
 *               smtpTlsRejectUnauthorized:
 *                 type: boolean
 *                 description: Whether to reject unauthorized or self-signed TLS certificates for SMTP connections
 *                 example: true
 *               smtpUser:
 *                 type: string
 *                 maxLength: 256
 *                 nullable: true
 *                 description: Username for authenticating with the SMTP server
 *                 example: no-reply@example.com
 *               smtpPassword:
 *                 type: string
 *                 maxLength: 256
 *                 nullable: true
 *                 description: Password for authenticating with the SMTP server
 *                 example: SecurePassword123!
 *               smtpFrom:
 *                 type: string
 *                 maxLength: 256
 *                 nullable: true
 *                 description: Default "from" used for outgoing SMTP emails
 *                 example: no-reply@example.com
 *               githubSyncToken:
 *                 type: string
 *                 nullable: true
 *                 description: GitHub token for issue sync (fine-grained PAT with Issues read/write and Metadata read). Checked with GitHub, then stored encrypted and never returned; null clears it (also while GITHUB_SYNC_TOKEN is set, so the stored value does not come back when the variable is removed). Setting it is rejected while GITHUB_SYNC_TOKEN is set, and in production while SECRET_KEY is the published example value
 *                 example: github_pat_11AAAAAAA0abcdefghijklmnopqrstuvwxyz
 *     responses:
 *       200:
 *         description: Configuration updated successfully
 *         content:
 *           application/json:
 *             schema:
 *               type: object
 *               required:
 *                 - item
 *               properties:
 *                 item:
 *                   $ref: '#/components/schemas/Config'
 *       409:
 *         description: A GitHub sync token was sent while the GITHUB_SYNC_TOKEN environment variable is set, or SECRET_KEY is the published example value in production (the stored token could be decrypted from a database backup)
 *       422:
 *         description: Invalid GitHub token, rejected by GitHub, or GitHub could not be reached to check it
 */

const { isPublishedSecret } = require('../../../utils/secret-box');

// GitHub 토큰 모양(classic ghp_…, fine-grained github_pat_…). inputs 규칙으로 걸면 오류에 넣은 값이 되돌아가 코드에서 본다.
const GITHUB_TOKEN_REGEX = /^[A-Za-z0-9_]{20,255}$/;

const Errors = {
  INVALID_GITHUB_SYNC_TOKEN: {
    invalidGithubSyncToken: 'Invalid GitHub token',
  },
  GITHUB_SYNC_TOKEN_FROM_ENVIRONMENT: {
    githubSyncTokenFromEnvironment: 'GitHub token set by environment',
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
    instanceName: {
      type: 'string',
      maxLength: 32,
      allowNull: true,
    },
    smtpHost: {
      type: 'string',
      isNotEmptyString: true,
      maxLength: 256,
      allowNull: true,
    },
    smtpPort: {
      type: 'number',
      min: 0,
      max: 65535,
      allowNull: true,
    },
    smtpName: {
      type: 'string',
      isNotEmptyString: true,
      maxLength: 256,
      allowNull: true,
    },
    smtpSecure: {
      type: 'boolean',
    },
    smtpTlsRejectUnauthorized: {
      type: 'boolean',
    },
    smtpUser: {
      type: 'string',
      isNotEmptyString: true,
      maxLength: 256,
      allowNull: true,
    },
    smtpPassword: {
      type: 'string',
      isNotEmptyString: true,
      maxLength: 256,
      allowNull: true,
    },
    smtpFrom: {
      type: 'string',
      isNotEmptyString: true,
      maxLength: 256,
      allowNull: true,
    },
    githubSyncToken: {
      type: 'string',
      allowNull: true,
    },
  },

  exits: {
    invalidGithubSyncToken: {
      responseType: 'unprocessableEntity',
    },
    githubSyncTokenFromEnvironment: {
      responseType: 'conflict',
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

    if (inputs.githubSyncToken !== undefined) {
      // 환경변수로 정한 토큰은 화면에서 바꿀 수 없다(바꾸려면 환경변수를 고친다). 화면에서 저장해 둔 값은 지울 수 있다
      // (남겨 두면 환경변수를 뺐을 때 그 값이 되살아난다).
      if (inputs.githubSyncToken !== null && sails.config.custom.githubSyncToken) {
        throw Errors.GITHUB_SYNC_TOKEN_FROM_ENVIRONMENT;
      }

      // SECRET_KEY 가 공개된 예시 값이면 DB 백업만 가진 사람도 토큰을 풀 수 있어 운영에서는 넣지 못한다(지우기는 된다)
      if (
        inputs.githubSyncToken !== null &&
        sails.config.environment === 'production' &&
        isPublishedSecret(sails.config.session.secret)
      ) {
        throw Errors.SECRET_KEY_IS_DEFAULT;
      }

      if (inputs.githubSyncToken !== null && !GITHUB_TOKEN_REGEX.test(inputs.githubSyncToken)) {
        throw Errors.INVALID_GITHUB_SYNC_TOKEN;
      }
    }

    const pickedValues = _.pick(inputs, [
      'instanceName',
      'smtpHost',
      'smtpPort',
      'smtpName',
      'smtpSecure',
      'smtpTlsRejectUnauthorized',
      'smtpUser',
      'smtpPassword',
      'smtpFrom',
      'githubSyncToken',
    ]);

    // 공백만 넣은 이름은 지운 것으로 본다
    const values = _.isString(pickedValues.instanceName)
      ? { ...pickedValues, instanceName: pickedValues.instanceName.trim() || null }
      : pickedValues;

    const config = await sails.helpers.config.updateMain
      .with({
        values,
        actorUser: currentUser,
        request: this.req,
      })
      .intercept('githubSyncTokenRejected', () => Errors.GITHUB_SYNC_TOKEN_REJECTED)
      .intercept('githubUnavailable', () => Errors.GITHUB_UNAVAILABLE);

    return {
      item: sails.helpers.config.presentOne(config),
    };
  },
};
