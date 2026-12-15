/*!
 * Copyright (c) 2024 PLANKA Software GmbH
 * Licensed under the Fair Use License: https://github.com/plankanban/planka/blob/master/LICENSE.md
 */

/* Query methods */

const getByWikiPageId = (wikiPageId) => WikiPageRevision.find({ wikiPageId }).sort('version DESC');

const getOneById = async (id) => (await WikiPageRevision.findOne({ id })) || null;

// db: 트랜잭션 연결(선택)
const createOne = (values, db) => {
  const query = WikiPageRevision.create({ ...values }).fetch();

  return db ? query.usingConnection(db) : query;
};

module.exports = {
  getByWikiPageId,
  getOneById,
  createOne,
};
