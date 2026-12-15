/*!
 * Copyright (c) 2024 PLANKA Software GmbH
 * Licensed under the Fair Use License: https://github.com/plankanban/planka/blob/master/LICENSE.md
 */

/* Query methods */

const getByWikiPageId = (wikiPageId) => WikiPageAttachment.find({ wikiPageId }).sort('id');

const getByWikiPageIds = (wikiPageIds) =>
  WikiPageAttachment.find({ wikiPageId: wikiPageIds }).sort('id');

const getOneById = async (id) => (await WikiPageAttachment.findOne({ id })) || null;

// 카드 첨부와 같이 UploadedFile 참조를 하나 늘린다
const createOne = (values) =>
  sails.getDatastore().transaction(async (db) => {
    const wikiPageAttachment = await WikiPageAttachment.create({ ...values })
      .fetch()
      .usingConnection(db);

    const queryResult = await sails
      .sendNativeQuery(
        'UPDATE uploaded_file SET references_total = references_total + 1, updated_at = $1 WHERE id = $2 AND references_total IS NOT NULL',
        [new Date().toISOString(), values.data.uploadedFileId],
      )
      .usingConnection(db);

    if (queryResult.rowCount === 0) {
      throw 'uploadedFileNotFound';
    }

    return wikiPageAttachment;
  });

const updateOne = async (id, values) =>
  (await WikiPageAttachment.updateOne({ id }).set({ ...values })) || null;

// 행을 지우고 UploadedFile 참조를 하나 줄인다(카드 첨부 deleteOne 과 같은 방식)
// outerDb: 바깥 트랜잭션(선택). 없으면 자체 트랜잭션
const deleteOne = (id, outerDb) => {
  const run = async (db) => {
    const wikiPageAttachment = await WikiPageAttachment.destroyOne({ id }).usingConnection(db);

    if (!wikiPageAttachment) {
      return { wikiPageAttachment: null, uploadedFile: null };
    }

    const queryResult = await sails
      .sendNativeQuery(
        'UPDATE uploaded_file SET references_total = CASE WHEN references_total > 1 THEN references_total - 1 END, updated_at = $1 WHERE id = $2 RETURNING *',
        [new Date().toISOString(), wikiPageAttachment.data.uploadedFileId],
      )
      .usingConnection(db);

    return {
      wikiPageAttachment,
      uploadedFile: queryResult.rows[0] && UploadedFile.qm.transformRowToModel(queryResult.rows[0]),
    };
  };

  return outerDb ? run(outerDb) : sails.getDatastore().transaction(run);
};

module.exports = {
  getByWikiPageId,
  getByWikiPageIds,
  getOneById,
  createOne,
  updateOne,
  deleteOne,
};
