/*!
 * Copyright (c) 2024 PLANKA Software GmbH
 * Licensed under the Fair Use License: https://github.com/plankanban/planka/blob/master/LICENSE.md
 */

/**
 * @swagger
 * /wiki-page-attachments/{id}:
 *   delete:
 *     summary: Delete wiki page attachment
 *     description: Deletes a wiki page attachment and releases its file. Requires edit rights on the page.
 *     tags:
 *       - Wiki Page Attachments
 *     operationId: deleteWikiPageAttachment
 *     parameters:
 *       - name: id
 *         in: path
 *         required: true
 *         description: ID of the attachment
 *         schema:
 *           type: string
 *           example: "1357158568008091264"
 *     responses:
 *       200:
 *         description: Attachment deleted successfully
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
const { getAccessibleAttachment } = require('../../../utils/wiki-access');
const { canEditWikiPage } = require('../../../utils/wiki-permissions');

const Errors = {
  NOT_ENOUGH_RIGHTS: {
    notEnoughRights: 'Not enough rights',
  },
  ATTACHMENT_NOT_FOUND: {
    attachmentNotFound: 'Attachment not found',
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
    attachmentNotFound: {
      responseType: 'notFound',
    },
    notEnoughRights: {
      responseType: 'forbidden',
    },
  },

  async fn(inputs) {
    const { currentUser } = this.req;
    const { attachment, page, project, isManager } = await getAccessibleAttachment(
      inputs.id,
      currentUser,
    );

    if (!canEditWikiPage({ page, userId: currentUser.id, isManager })) {
      throw Errors.NOT_ENOUGH_RIGHTS;
    }

    const deleted = await sails.helpers.wikiPageAttachments.deleteOne.with({
      record: attachment,
      project,
      request: this.req,
    });

    if (!deleted) {
      throw Errors.ATTACHMENT_NOT_FOUND;
    }

    return {
      item: sails.helpers.wikiPageAttachments.presentOne(deleted),
    };
  },
};
