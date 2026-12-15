/*!
 * Copyright (c) 2024 PLANKA Software GmbH
 * Licensed under the Fair Use License: https://github.com/plankanban/planka/blob/master/LICENSE.md
 */

/* Query methods */

const getByProjectId = (projectId) => WikiPage.find({ projectId }).sort('id');

const getOneById = async (id) => (await WikiPage.findOne({ id })) || null;

const getByIds = (ids) => WikiPage.find({ id: ids }).sort('id');

const getChildrenCount = (id) => WikiPage.count({ parentId: id });

const createOne = (values) => WikiPage.create({ ...values }).fetch();

// criteria 는 { id } 또는 { id, version }(낙관적 잠금). 맞는 행이 없으면 null
const updateOne = async (criteria, values) =>
  (await WikiPage.updateOne(criteria).set({ ...values })) || null;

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
