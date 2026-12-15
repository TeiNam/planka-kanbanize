/*!
 * Copyright (c) 2024 PLANKA Software GmbH
 * Licensed under the Fair Use License: https://github.com/plankanban/planka/blob/master/LICENSE.md
 */

/**
 * @swagger
 * /boards/{id}/github-link:
 *   post:
 *     summary: Link board to GitHub repository
 *     description: Links a board to a GitHub repository for issue sync. Cards created after linking get GitHub issues and their open/closed state is kept in sync. Requires project manager rights and a GitHub sync token for the board's project (Project settings → GitHub).
 *     tags:
 *       - Boards
 *     operationId: linkBoardToGithub
 *     parameters:
 *       - name: id
 *         in: path
 *         required: true
 *         description: ID of the board to link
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
 *               - repository
 *             properties:
 *               repository:
 *                 type: string
 *                 maxLength: 140
 *                 description: GitHub repository (owner/repo)
 *                 example: octocat/hello-world
 *               isPublicConfirmed:
 *                 type: boolean
 *                 description: Required for public repositories - card titles and descriptions become publicly visible
 *                 example: false
 *     responses:
 *       200:
 *         description: Board linked successfully
 *         content:
 *           application/json:
 *             schema:
 *               type: object
 *               required:
 *                 - item
 *               properties:
 *                 item:
 *                   $ref: '#/components/schemas/Board'
 *       401:
 *         $ref: '#/components/responses/Unauthorized'
 *       403:
 *         $ref: '#/components/responses/Forbidden'
 *       404:
 *         $ref: '#/components/responses/NotFound'
 *       409:
 *         $ref: '#/components/responses/Conflict'
 *       422:
 *         $ref: '#/components/responses/UnprocessableEntity'
 */

const { idInput } = require('../../../utils/inputs');
const { createGithubClient } = require('../../../utils/github-client');

const Errors = {
  BOARD_NOT_FOUND: {
    boardNotFound: 'Board not found',
  },
  NOT_ENOUGH_RIGHTS: {
    notEnoughRights: 'Not enough rights',
  },
  GITHUB_SYNC_NOT_CONFIGURED: {
    githubSyncNotConfigured: 'GitHub sync not configured',
  },
  GITHUB_SYNC_TOKEN_UNREADABLE: {
    githubSyncTokenUnreadable: 'GitHub token unreadable',
  },
  INVALID_REPOSITORY: {
    invalidRepository: 'Invalid repository',
  },
  REPOSITORY_NOT_ACCESSIBLE: {
    repositoryNotAccessible: 'Repository not accessible',
  },
  REPOSITORY_ARCHIVED: {
    repositoryArchived: 'Repository archived',
  },
  ISSUES_DISABLED: {
    issuesDisabled: 'Issues disabled',
  },
  PUBLIC_REPOSITORY_NOT_CONFIRMED: {
    publicRepositoryNotConfirmed: 'Public repository not confirmed',
  },
};

module.exports = {
  inputs: {
    id: {
      ...idInput,
      required: true,
    },
    repository: {
      type: 'string',
      required: true,
      maxLength: 140,
    },
    isPublicConfirmed: {
      type: 'boolean',
    },
  },

  exits: {
    boardNotFound: {
      responseType: 'notFound',
    },
    notEnoughRights: {
      responseType: 'forbidden',
    },
    githubSyncNotConfigured: {
      responseType: 'unprocessableEntity',
    },
    githubSyncTokenUnreadable: {
      responseType: 'conflict',
    },
    invalidRepository: {
      responseType: 'unprocessableEntity',
    },
    repositoryNotAccessible: {
      responseType: 'unprocessableEntity',
    },
    repositoryArchived: {
      responseType: 'unprocessableEntity',
    },
    issuesDisabled: {
      responseType: 'unprocessableEntity',
    },
    publicRepositoryNotConfirmed: {
      responseType: 'conflict',
    },
  },

  async fn(inputs) {
    const { currentUser } = this.req;

    const { board, project } = await sails.helpers.boards
      .getPathToProjectById(inputs.id)
      .intercept('pathNotFound', () => Errors.BOARD_NOT_FOUND);

    // 연결하면 카드 내용이 GitHub 에 게시되므로 프로젝트 관리자만 할 수 있다
    const isProjectManager = await sails.helpers.users.isProjectManager(currentUser.id, project.id);

    if (!isProjectManager) {
      const isBoardMember = await sails.helpers.users.isBoardMember(currentUser.id, board.id);
      throw isBoardMember ? Errors.NOT_ENOUGH_RIGHTS : Errors.BOARD_NOT_FOUND; // Forbidden
    }

    // 보드가 속한 프로젝트의 토큰(프로젝트 설정 → GitHub)을 쓴다
    const token = await sails.helpers.githubSync.getToken.with({ projectId: project.id });

    if (!token) {
      // 행은 있는데 풀 수 없으면(SECRET_KEY 가 바뀜) 다시 넣으라고 알린다
      const storedToken = await ProjectGithubSyncToken.qm.getOneByProjectId(project.id);
      throw storedToken ? Errors.GITHUB_SYNC_TOKEN_UNREADABLE : Errors.GITHUB_SYNC_NOT_CONFIGURED;
    }

    const linkedBoard = await sails.helpers.githubSync.linkBoard
      .with({
        board,
        repository: inputs.repository,
        isPublicConfirmed: !!inputs.isPublicConfirmed,
        actorUser: currentUser,
        client: createGithubClient({
          token,
          proxyUrl: sails.config.custom.outgoingProxy,
        }),
        request: this.req,
      })
      .intercept('invalidRepository', () => Errors.INVALID_REPOSITORY)
      .intercept('repositoryNotAccessible', () => Errors.REPOSITORY_NOT_ACCESSIBLE)
      .intercept('repositoryArchived', () => Errors.REPOSITORY_ARCHIVED)
      .intercept('issuesDisabled', () => Errors.ISSUES_DISABLED)
      .intercept('publicRepositoryNotConfirmed', () => Errors.PUBLIC_REPOSITORY_NOT_CONFIRMED);

    if (!linkedBoard) {
      throw Errors.BOARD_NOT_FOUND;
    }

    return {
      item: linkedBoard,
    };
  },
};
