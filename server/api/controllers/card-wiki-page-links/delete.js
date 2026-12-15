/*!
 * Copyright (c) 2024 PLANKA Software GmbH
 * Licensed under the Fair Use License: https://github.com/plankanban/planka/blob/master/LICENSE.md
 */

/**
 * @swagger
 * /card-wiki-page-links/{id}:
 *   delete:
 *     summary: Unlink wiki page from card
 *     description: Deletes a card-wiki page link. Requires editor role on the card's board.
 *     tags:
 *       - Card Wiki Page Links
 *     operationId: deleteCardWikiPageLink
 *     parameters:
 *       - name: id
 *         in: path
 *         required: true
 *         description: ID of the link
 *         schema:
 *           type: string
 *           example: "1357158568008091264"
 *     responses:
 *       200:
 *         description: Link deleted successfully
 *         content:
 *           application/json:
 *             schema:
 *               type: object
 *               required:
 *                 - item
 *               properties:
 *                 item:
 *                   type: object
 *       401:
 *         $ref: '#/components/responses/Unauthorized'
 *       403:
 *         $ref: '#/components/responses/Forbidden'
 *       404:
 *         $ref: '#/components/responses/NotFound'
 */

const { idInput } = require('../../../utils/inputs');

const Errors = {
  NOT_ENOUGH_RIGHTS: {
    notEnoughRights: 'Not enough rights',
  },
  CARD_NOT_FOUND: {
    cardNotFound: 'Card not found',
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
    notEnoughRights: {
      responseType: 'forbidden',
    },
    cardNotFound: {
      responseType: 'notFound',
    },
  },

  async fn(inputs) {
    const { currentUser } = this.req;

    const link = await CardWikiPageLink.qm.getOneById(inputs.id);

    if (!link) {
      throw Errors.CARD_NOT_FOUND;
    }

    const { board } = await sails.helpers.cards
      .getPathToProjectById(link.cardId)
      .intercept('pathNotFound', () => Errors.CARD_NOT_FOUND);

    const boardMembership = await BoardMembership.qm.getOneByBoardIdAndUserId(
      board.id,
      currentUser.id,
    );

    if (!boardMembership) {
      throw Errors.CARD_NOT_FOUND;
    }

    if (boardMembership.role !== BoardMembership.Roles.EDITOR) {
      throw Errors.NOT_ENOUGH_RIGHTS;
    }

    const deleted = await sails.helpers.cardWikiPageLinks.deleteOne.with({
      record: link,
      boardId: board.id,
      request: this.req,
    });

    if (!deleted) {
      throw Errors.CARD_NOT_FOUND;
    }

    return {
      item: sails.helpers.cardWikiPageLinks.presentOne(deleted),
    };
  },
};
