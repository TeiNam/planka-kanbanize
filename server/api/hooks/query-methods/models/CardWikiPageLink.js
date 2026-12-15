/*!
 * Copyright (c) 2024 PLANKA Software GmbH
 * Licensed under the Fair Use License: https://github.com/plankanban/planka/blob/master/LICENSE.md
 */

/* Query methods */

const getByCardIds = (cardIds) => CardWikiPageLink.find({ cardId: cardIds }).sort('id');

const getByWikiPageId = (wikiPageId) => CardWikiPageLink.find({ wikiPageId }).sort('id');

const getByCardId = (cardId) => CardWikiPageLink.find({ cardId }).sort('id');

const getOneById = async (id) => (await CardWikiPageLink.findOne({ id })) || null;

// 같은 (카드, 문서) 쌍이면 오류 E_UNIQUE 를 그대로 던진다
const createOne = (values) => CardWikiPageLink.create({ ...values }).fetch();

const deleteOne = async (id) => (await CardWikiPageLink.destroyOne({ id })) || null;

const deleteByCardId = (cardId) => CardWikiPageLink.destroy({ cardId }).fetch();

module.exports = {
  getByCardIds,
  getByWikiPageId,
  getByCardId,
  getOneById,
  createOne,
  deleteOne,
  deleteByCardId,
};
