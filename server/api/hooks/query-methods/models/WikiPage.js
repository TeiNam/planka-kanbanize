/*!
 * Copyright (c) 2024 PLANKA Software GmbH
 * Licensed under the Fair Use License: https://github.com/plankanban/planka/blob/master/LICENSE.md
 */

/* Query methods */

// 트리·목록용: 본문(HTML 은 최대 5 MiB)을 읽지 않는다
const getByProjectId = (projectId) =>
  WikiPage.find({ where: { projectId }, omit: ['body'] }).sort('id');

const getOneById = async (id) => (await WikiPage.findOne({ id })) || null;

const getByIds = (ids) => WikiPage.find({ id: ids }).sort('id');

const getChildrenCount = (id) => WikiPage.count({ parentId: id });

// db: 트랜잭션 연결(선택)
const withDb = (query, db) => (db ? query.usingConnection(db) : query);

const createOne = (values, db) => withDb(WikiPage.create({ ...values }).fetch(), db);

// criteria 는 { id } 또는 { id, version }(낙관적 잠금). 맞는 행이 없으면 null
const updateOne = async (criteria, values, db) =>
  (await withDb(WikiPage.updateOne(criteria).set({ ...values }), db)) || null;

const deleteOne = async (id) => (await WikiPage.destroyOne({ id })) || null;

module.exports = {
  getByProjectId,
  getOneById,
  getByIds,
  getChildrenCount,
  createOne,
  updateOne,
  deleteOne,
};
