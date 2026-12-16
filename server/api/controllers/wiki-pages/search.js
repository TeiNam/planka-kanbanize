/*!
 * Copyright (c) 2024 PLANKA Software GmbH
 * Licensed under the Fair Use License: https://github.com/plankanban/planka/blob/master/LICENSE.md
 */

/**
 * @swagger
 * /projects/{projectId}/wiki-search:
 *   get:
 *     summary: Search wiki pages by meaning
 *     description: Finds wiki pages of a project whose content is close in meaning to the query (semantic search). Returns the closest section of each page, at most 10 pages, without archived pages. Requires project membership and the wiki search embedder.
 *     tags:
 *       - Wiki Pages
 *     operationId: searchWikiPages
 *     parameters:
 *       - name: projectId
 *         in: path
 *         required: true
 *         description: ID of the project
 *         schema:
 *           type: string
 *           example: "1357158568008091264"
 *       - name: q
 *         in: query
 *         required: true
 *         description: Search query (1-200 characters after trimming)
 *         schema:
 *           type: string
 *           maxLength: 200
 *           example: 배포 롤백 절차
 *     responses:
 *       200:
 *         description: Search results, closest first
 *         content:
 *           application/json:
 *             schema:
 *               type: object
 *               required:
 *                 - items
 *               properties:
 *                 items:
 *                   type: array
 *                   items:
 *                     type: object
 *                     required:
 *                       - wikiPageId
 *                       - heading
 *                       - snippet
 *                       - distance
 *                     properties:
 *                       wikiPageId:
 *                         type: string
 *                         description: ID of the wiki page
 *                         example: "1357158568008091265"
 *                       heading:
 *                         type: string
 *                         nullable: true
 *                         description: Heading of the closest section (null for text before the first heading)
 *                         example: 롤백
 *                       snippet:
 *                         type: string
 *                         description: Part of the closest section
 *                         example: 이전 이미지 태그로 되돌린다
 *                       distance:
 *                         type: number
 *                         description: Negative MaxSim score, lower is closer
 *                         example: -42.5
 *       400:
 *         $ref: '#/components/responses/ValidationError'
 *       401:
 *         $ref: '#/components/responses/Unauthorized'
 *       404:
 *         $ref: '#/components/responses/NotFound'
 *       503:
 *         $ref: '#/components/responses/ServiceUnavailable'
 */

const { idInput } = require('../../../utils/inputs');

const MAX_QUERY_LENGTH = 200;

const Errors = {
  WIKI_SEARCH_NOT_ENABLED: {
    wikiSearchNotEnabled: 'Wiki search is not enabled',
  },
  PROJECT_NOT_FOUND: {
    projectNotFound: 'Project not found',
  },
  INVALID_QUERY: {
    invalidQuery: `Query must be 1-${MAX_QUERY_LENGTH} characters`,
  },
  WIKI_SEARCH_UNAVAILABLE: {
    wikiSearchUnavailable: 'Wiki search is temporarily unavailable',
  },
};

module.exports = {
  inputs: {
    projectId: {
      ...idInput,
      required: true,
    },
    q: {
      type: 'string',
      required: true,
    },
  },

  exits: {
    wikiSearchNotEnabled: {
      responseType: 'notFound',
    },
    projectNotFound: {
      responseType: 'notFound',
    },
    invalidQuery: {
      responseType: 'badRequest',
    },
    wikiSearchUnavailable: {
      responseType: 'serviceUnavailable',
    },
  },

  async fn(inputs) {
    if (!(await sails.helpers.wikiSearch.isEnabled())) {
      throw Errors.WIKI_SEARCH_NOT_ENABLED;
    }

    const { isMember } = await sails.helpers.wikiPages.getAccess.with({
      projectId: inputs.projectId,
      user: this.req.currentUser,
    });

    if (!isMember) {
      throw Errors.PROJECT_NOT_FOUND;
    }

    const query = inputs.q.trim();

    if (query.length === 0 || Array.from(query).length > MAX_QUERY_LENGTH) {
      throw Errors.INVALID_QUERY;
    }

    const items = await sails.helpers.wikiSearch.search
      .with({ projectId: inputs.projectId, query })
      .intercept('embedderUnavailable', () => Errors.WIKI_SEARCH_UNAVAILABLE);

    return { items };
  },
};
