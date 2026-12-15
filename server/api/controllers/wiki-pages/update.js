/*!
 * Copyright (c) 2024 PLANKA Software GmbH
 * Licensed under the Fair Use License: https://github.com/plankanban/planka/blob/master/LICENSE.md
 */

/**
 * @swagger
 * /wiki-pages/{id}:
 *   patch:
 *     summary: Update wiki page
 *     description: Updates a wiki page. Changing title or body requires baseVersion (the version the edit was based on); a different current version returns 409. Title and body changes create a revision. Editing fields require edit rights; othersPermission requires the author or a project manager.
 *     tags:
 *       - Wiki Pages
 *     operationId: updateWikiPage
 *     parameters:
 *       - name: id
 *         in: path
 *         required: true
 *         description: ID of the wiki page
 *         schema:
 *           type: string
 *           example: "1357158568008091264"
 *     requestBody:
 *       required: true
 *       content:
 *         application/json:
 *           schema:
 *             type: object
 *             properties:
 *               title:
 *                 type: string
 *                 maxLength: 256
 *               body:
 *                 type: string
 *                 description: Markdown body (not allowed for HTML pages)
 *               baseVersion:
 *                 type: number
 *                 description: Required when title or body is sent
 *               parentId:
 *                 type: string
 *                 nullable: true
 *               othersPermission:
 *                 type: string
 *                 enum:
 *                   - edit
 *                   - read
 *               isArchived:
 *                 type: boolean
 *     responses:
 *       200:
 *         description: Wiki page updated successfully
 *         content:
 *           application/json:
 *             schema:
 *               type: object
 *               required:
 *                 - item
 *               properties:
 *                 item:
 *                   type: object
 *       400:
 *         $ref: '#/components/responses/ValidationError'
 *       401:
 *         $ref: '#/components/responses/Unauthorized'
 *       403:
 *         $ref: '#/components/responses/Forbidden'
 *       404:
 *         $ref: '#/components/responses/NotFound'
 *       409:
 *         description: Wiki page changed since baseVersion
 *       422:
 *         description: Invalid parent, body too large, or body sent for an HTML page
 */

const { idInput } = require('../../../utils/inputs');
const { getAccessiblePage } = require('../../../utils/wiki-access');
const { MAX_TITLE_LENGTH, isBodyTooLarge } = require('../../../utils/wiki-tree');
const { canEditWikiPage, canChangeWikiPagePermission } = require('../../../utils/wiki-permissions');

const Errors = {
  WIKI_PAGE_NOT_FOUND: {
    wikiPageNotFound: 'Wiki page not found',
  },
  NOT_ENOUGH_RIGHTS: {
    notEnoughRights: 'Not enough rights',
  },
  INVALID_TITLE: {
    invalidTitle: 'Invalid title',
  },
  BASE_VERSION_REQUIRED: {
    baseVersionRequired: 'Base version is required',
  },
  BODY_TOO_LARGE: {
    bodyTooLarge: 'Body too large',
  },
  INVALID_HTML_FILE: {
    invalidHtmlFile: 'Invalid HTML file',
  },
  INVALID_PARENT: {
    invalidParent: 'Invalid parent',
  },
  VERSION_CONFLICT: {
    versionConflict: 'Wiki page changed',
  },
};

const EDIT_FIELDS = ['title', 'body', 'parentId', 'isArchived'];

module.exports = {
  inputs: {
    id: {
      ...idInput,
      required: true,
    },
    title: {
      type: 'string',
      maxLength: MAX_TITLE_LENGTH,
    },
    body: {
      type: 'string',
    },
    baseVersion: {
      type: 'number',
      min: 1,
      isInteger: true,
    },
    parentId: {
      ...idInput,
      allowNull: true,
    },
    othersPermission: {
      type: 'string',
      isIn: Object.values(WikiPage.OthersPermissions),
    },
    isArchived: {
      type: 'boolean',
    },
  },

  exits: {
    wikiPageNotFound: {
      responseType: 'notFound',
    },
    notEnoughRights: {
      responseType: 'forbidden',
    },
    invalidTitle: {
      responseType: 'badRequest',
    },
    baseVersionRequired: {
      responseType: 'badRequest',
    },
    bodyTooLarge: {
      responseType: 'unprocessableEntity',
    },
    invalidHtmlFile: {
      responseType: 'unprocessableEntity',
    },
    invalidParent: {
      responseType: 'unprocessableEntity',
    },
    versionConflict: {
      responseType: 'conflict',
    },
  },

  async fn(inputs) {
    const { currentUser } = this.req;
    const { page, isManager } = await getAccessiblePage(inputs.id, currentUser);
    const permissionArgs = { page, userId: currentUser.id, isManager };

    const values = _.pick(inputs, [...EDIT_FIELDS, 'othersPermission']);

    if (
      EDIT_FIELDS.some((field) => values[field] !== undefined) &&
      !canEditWikiPage(permissionArgs)
    ) {
      throw Errors.NOT_ENOUGH_RIGHTS;
    }

    if (values.othersPermission !== undefined && !canChangeWikiPagePermission(permissionArgs)) {
      throw Errors.NOT_ENOUGH_RIGHTS;
    }

    if (values.title !== undefined) {
      values.title = values.title.trim();

      if (!values.title) {
        throw Errors.INVALID_TITLE;
      }
    }

    if (values.body !== undefined) {
      // HTML 본문은 업로드로만 바꾼다
      if (page.type === WikiPage.Types.HTML) {
        throw Errors.INVALID_HTML_FILE;
      }

      if (isBodyTooLarge(values.body)) {
        throw Errors.BODY_TOO_LARGE;
      }
    }

    // Sails inputs 로는 "title·body 가 있으면 필수" 를 표현할 수 없어 직접 검사한다
    if (
      (values.title !== undefined || values.body !== undefined) &&
      inputs.baseVersion === undefined
    ) {
      throw Errors.BASE_VERSION_REQUIRED;
    }

    const updatedPage = await sails.helpers.wikiPages.updateOne
      .with({
        record: page,
        values,
        baseVersion: inputs.baseVersion,
        actorUser: currentUser,
        request: this.req,
      })
      .intercept('invalidParent', () => Errors.INVALID_PARENT)
      .intercept('versionConflict', () => Errors.VERSION_CONFLICT);

    return {
      item: sails.helpers.wikiPages.presentOne(updatedPage),
    };
  },
};
