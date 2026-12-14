/*!
 * Copyright (c) 2024 PLANKA Software GmbH
 * Licensed under the Fair Use License: https://github.com/plankanban/planka/blob/master/LICENSE.md
 */

/**
 * @swagger
 * /boards/{id}/github-link:
 *   delete:
 *     summary: Unlink board from GitHub repository
 *     description: Stops GitHub issue sync for a board. Issue links already stored on cards are kept. Requires project manager rights.
 *     tags:
 *       - Boards
 *     operationId: unlinkBoardFromGithub
 *     parameters:
 *       - name: id
 *         in: path
 *         required: true
 *         description: ID of the board to unlink
 *         schema:
 *           type: string
 *           example: "1357158568008091264"
 *     responses:
 *       200:
 *         description: Board unlinked successfully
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
 */

const { idInput } = require('../../../utils/inputs');

const Errors = {
  BOARD_NOT_FOUND: {
    boardNotFound: 'Board not found',
  },
  NOT_ENOUGH_RIGHTS: {
    notEnoughRights: 'Not enough rights',
  },
};

module.exports = {
  inputs: {
    id: {
      ...idInput,
      required: true,
    },
  },

  exits: {
    boardNotFound: {
      responseType: 'notFound',
    },
    notEnoughRights: {
      responseType: 'forbidden',
    },
  },

  async fn(inputs) {
    const { currentUser } = this.req;

    const { board, project } = await sails.helpers.boards
      .getPathToProjectById(inputs.id)
      .intercept('pathNotFound', () => Errors.BOARD_NOT_FOUND);

    const isProjectManager = await sails.helpers.users.isProjectManager(currentUser.id, project.id);

    if (!isProjectManager) {
      const isBoardMember = await sails.helpers.users.isBoardMember(currentUser.id, board.id);
      throw isBoardMember ? Errors.NOT_ENOUGH_RIGHTS : Errors.BOARD_NOT_FOUND; // Forbidden
    }

    const unlinkedBoard = await sails.helpers.githubSync.unlinkBoard.with({
      board,
      request: this.req,
    });

    if (!unlinkedBoard) {
      throw Errors.BOARD_NOT_FOUND;
    }

    return {
      item: unlinkedBoard,
    };
  },
};
