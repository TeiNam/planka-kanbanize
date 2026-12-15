/*!
 * Copyright (c) 2024 PLANKA Software GmbH
 * Licensed under the Fair Use License: https://github.com/plankanban/planka/blob/master/LICENSE.md
 */

/* Query methods */

// 트리·목록용: 본문(HTML 은 최대 5 MiB)을 읽지 않는다
const getByProjectId = (projectId) =>
  WikiPage.find({ where: { projectId }, omit: ['body'] }).sort('id');

const getOneById = async (id) => (await WikiPage.findOne({ id })) || null;

// 권한 확인처럼 본문이 필요 없는 곳용
const getOneSummaryById = async (id) =>
  (await WikiPage.findOne({ where: { id }, omit: ['body'] })) || null;

const getByIds = (ids) => WikiPage.find({ where: { id: ids }, omit: ['body'] }).sort('id');

// db: 트랜잭션 연결(선택)
const withDb = (query, db) => (db ? query.usingConnection(db) : query);

const getChildrenCount = (id, db) => withDb(WikiPage.count({ parentId: id }), db);

const createOne = (values, db) => withDb(WikiPage.create({ ...values }).fetch(), db);

// criteria 는 { id } 또는 { id, version }(낙관적 잠금). 맞는 행이 없으면 null
const updateOne = async (criteria, values, db) =>
  (await withDb(WikiPage.updateOne(criteria).set({ ...values }), db)) || null;

const deleteOne = async (id, db) => (await withDb(WikiPage.destroyOne({ id }), db)) || null;

// 하위 만들기·옮기기와 삭제를 직렬화하려고 문서 행을 잠근다(트랜잭션 안에서만)
const lockOneById = (id, db) =>
  sails
    .sendNativeQuery('SELECT NULL FROM wiki_page WHERE id = $1 FOR UPDATE', [id])
    .usingConnection(db);

module.exports = {
  getByProjectId,
  getOneById,
  getOneSummaryById,
  getByIds,
  getChildrenCount,
  createOne,
  updateOne,
  deleteOne,
  lockOneById,
};
