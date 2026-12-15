/*!
 * Copyright (c) 2024 PLANKA Software GmbH
 * Licensed under the Fair Use License: https://github.com/plankanban/planka/blob/master/LICENSE.md
 */

/* Query methods */

const getByWikiPageId = (wikiPageId) => WikiPageAttachment.find({ wikiPageId }).sort('id');

const getByWikiPageIds = (wikiPageIds) =>
  WikiPageAttachment.find({ wikiPageId: wikiPageIds }).sort('id');

const getOneById = async (id) => (await WikiPageAttachment.findOne({ id })) || null;

const createOne = (values) => WikiPageAttachment.create({ ...values }).fetch();

const updateOne = async (id, values) =>
  (await WikiPageAttachment.updateOne({ id }).set({ ...values })) || null;

const deleteOne = async (id) => (await WikiPageAttachment.destroyOne({ id })) || null;

module.exports = {
  getByWikiPageId,
  getByWikiPageIds,
  getOneById,
  createOne,
  updateOne,
  deleteOne,
};
