/*!
 * Copyright (c) 2024 PLANKA Software GmbH
 * Licensed under the Fair Use License: https://github.com/plankanban/planka/blob/master/LICENSE.md
 */

/**
 * @swagger
 * /cards/{cardId}/wiki-page-links:
 *   post:
 *     summary: Link wiki page to card
 *     description: Links a wiki page of the same project to a card. Requires editor role on the card's board.
 *     tags:
 *       - Card Wiki Page Links
 *     operationId: createCardWikiPageLink
 *     parameters:
 *       - name: cardId
 *         in: path
 *         required: true
 *         description: ID of the card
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
 *               - wikiPageId
 *             properties:
 *               wikiPageId:
 *                 type: string
 *                 description: ID of the wiki page to link
 *                 example: "1357158568008091265"
 *     responses:
 *       200:
 *         description: Link created successfully
 *         content:
 *           application/json:
 *             schema:
 *               type: object
 *               required:
 *                 - item
 *                 - included
 *               properties:
 *                 item:
 *                   type: object
 *                 included:
 *                   type: object
 *                   properties:
 *                     wikiPages:
 *                       type: array
 *                       items:
 *                         type: object
 *       401:
 *         $ref: '#/components/responses/Unauthorized'
 *       403:
 *         $ref: '#/components/responses/Forbidden'
 *       404:
 *         $ref: '#/components/responses/NotFound'
 *       409:
 *         $ref: '#/components/responses/Conflict'
 *       422:
 *         $ref: '#/components/responses/ValidationError'
 */

const { idInput } = require('../../../utils/inputs');

const Errors = {
  NOT_ENOUGH_RIGHTS: {
    notEnoughRights: 'Not enough rights',
  },
  CARD_NOT_FOUND: {
    cardNotFound: 'Card not found',
  },
  WIKI_PAGE_NOT_FOUND: {
    wikiPageNotFound: 'Wiki page not found',
  },
  DIFFERENT_PROJECTS: {
    differentProjects: 'Card and wiki page are in different projects',
  },
  ALREADY_LINKED: {
    alreadyLinked: 'Wiki page already linked',
  },
};

module.exports = {
  inputs: {
    cardId: {
      ...idInput,
      required: true,
    },
    wikiPageId: {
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
    wikiPageNotFound: {
      responseType: 'notFound',
    },
    differentProjects: {
      responseType: 'unprocessableEntity',
    },
    alreadyLinked: {
      responseType: 'conflict',
    },
  },

  async fn(inputs) {
    const { currentUser } = this.req;

    const { card, board, project } = await sails.helpers.cards
      .getPathToProjectById(inputs.cardId)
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

    const wikiPage = await WikiPage.qm.getOneSummaryById(inputs.wikiPageId);

    if (!wikiPage) {
      throw Errors.WIKI_PAGE_NOT_FOUND;
    }

    if (wikiPage.projectId !== project.id) {
      // 문서 프로젝트의 멤버가 아니면 존재를 숨긴다
      const { isMember } = await sails.helpers.wikiPages.getAccess.with({
        projectId: wikiPage.projectId,
        user: currentUser,
      });

      throw isMember ? Errors.DIFFERENT_PROJECTS : Errors.WIKI_PAGE_NOT_FOUND;
    }

    const link = await sails.helpers.cardWikiPageLinks.createOne
      .with({
        card,
        wikiPage,
        actorUser: currentUser,
        request: this.req,
      })
      .intercept('alreadyLinked', () => Errors.ALREADY_LINKED);

    return {
      item: sails.helpers.cardWikiPageLinks.presentOne(link),
      included: {
        wikiPages: [sails.helpers.wikiPages.presentSummary(wikiPage)],
      },
    };
  },
};
