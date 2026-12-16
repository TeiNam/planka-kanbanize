/*!
 * Copyright (c) 2024 PLANKA Software GmbH
 * Licensed under the Fair Use License: https://github.com/plankanban/planka/blob/master/LICENSE.md
 */

const { getNextPosition } = require('../../../utils/wiki-tree');

module.exports = {
  inputs: {
    values: {
      type: 'ref',
      required: true,
    },
    actorUser: {
      type: 'ref',
      required: true,
    },
    request: {
      type: 'ref',
    },
  },

  exits: {
    invalidParent: {},
  },

  async fn(inputs) {
    const { values, actorUser } = inputs;
    const { projectId, parentId = null, type, title, body = '' } = values;

    const pages = await WikiPage.qm.getByProjectId(projectId);

    // 부모는 같은 프로젝트에 있어야 한다(새 문서라 순환은 없다)
    if (parentId !== null && !pages.some((page) => page.id === parentId)) {
      throw 'invalidParent';
    }

    const page = await sails.getDatastore().transaction(async (db) => {
      // 부모 행을 잠가 부모 삭제와 직렬화한다. 그사이 지워졌으면 invalidParent(FK 500 대신)
      if (parentId !== null && (await WikiPage.qm.lockOneById(parentId, db)).rowCount === 0) {
        return null;
      }

      const created = await WikiPage.qm.createOne(
        {
          projectId,
          parentId,
          type,
          title,
          body,
          version: 1,
          position: getNextPosition(pages, parentId),
          creatorUserId: actorUser.id,
        },
        db,
      );

      await WikiPageRevision.qm.createOne(
        {
          wikiPageId: created.id,
          version: 1,
          title,
          body,
          userId: actorUser.id,
        },
        db,
      );

      return created;
    });

    if (!page) {
      throw 'invalidParent';
    }

    const project = await Project.qm.getOneById(projectId);

    await sails.helpers.wikiPages.broadcast.with({
      project,
      event: 'wikiPageCreate',
      data: { item: sails.helpers.wikiPages.presentSummary(page) },
      request: inputs.request,
    });

    sails.helpers.wikiSearch.schedulePage.with({ wikiPageId: page.id });

    return page;
  },
};
