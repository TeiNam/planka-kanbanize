/*!
 * Copyright (c) 2024 PLANKA Software GmbH
 * Licensed under the Fair Use License: https://github.com/plankanban/planka/blob/master/LICENSE.md
 */

/* Query methods */

const getByWikiPageId = (wikiPageId) => WikiPageRevision.find({ wikiPageId }).sort('version DESC');

const getOneById = async (id) => (await WikiPageRevision.findOne({ id })) || null;

const createOne = (values) => WikiPageRevision.create({ ...values }).fetch();

module.exports = {
  getByWikiPageId,
  getOneById,
  createOne,
};
