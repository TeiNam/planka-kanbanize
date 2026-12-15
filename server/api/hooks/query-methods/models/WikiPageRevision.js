/*!
 * Copyright (c) 2024 PLANKA Software GmbH
 * Licensed under the Fair Use License: https://github.com/plankanban/planka/blob/master/LICENSE.md
 */

/* Query methods */

// 본문 없이 최신 순 목록
const getByWikiPageId = (wikiPageId) =>
  WikiPageRevision.find({ where: { wikiPageId }, omit: ['body'] }).sort('version DESC');

const getLatestByWikiPageId = async (wikiPageId) => {
  const [revision] = await WikiPageRevision.find({ where: { wikiPageId }, omit: ['body'] })
    .sort('version DESC')
    .limit(1);

  return revision || null;
};

const getOneById = async (id) => (await WikiPageRevision.findOne({ id })) || null;

// db: 트랜잭션 연결(선택)
const createOne = (values, db) => {
  const query = WikiPageRevision.create({ ...values }).fetch();

  return db ? query.usingConnection(db) : query;
};

module.exports = {
  getByWikiPageId,
  getLatestByWikiPageId,
  getOneById,
  createOne,
};
