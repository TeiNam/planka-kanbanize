/*!
 * Copyright (c) 2024 PLANKA Software GmbH
 * Licensed under the Fair Use License: https://github.com/plankanban/planka/blob/master/LICENSE.md
 */

/**
 * @swagger
 * /wiki-page-attachments/{id}:
 *   patch:
 *     summary: Update wiki page attachment
 *     description: Renames a wiki page attachment. Requires edit rights on the page.
 *     tags:
 *       - Wiki Page Attachments
 *     operationId: updateWikiPageAttachment
 *     parameters:
 *       - name: id
 *         in: path
 *         required: true
 *         description: ID of the attachment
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
 *               - name
 *             properties:
 *               name:
 *                 type: string
 *                 maxLength: 128
 *     responses:
 *       200:
 *         description: Attachment updated successfully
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
 */

const { idInput } = require('../../../utils/inputs');
const { getAccessibleAttachment } = require('../../../utils/wiki-access');
const { canEditWikiPage } = require('../../../utils/wiki-permissions');

const Errors = {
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
    name: {
      type: 'string',
      isNotEmptyString: true,
      maxLength: 128,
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

    const updated = await sails.helpers.wikiPageAttachments.updateOne.with({
      record: attachment,
      values: { name: inputs.name },
      project,
      request: this.req,
    });

    return {
      item: sails.helpers.wikiPageAttachments.presentOne(updated || attachment),
    };
  },
};
