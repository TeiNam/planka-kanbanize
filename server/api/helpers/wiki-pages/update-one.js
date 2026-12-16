/*!
 * Copyright (c) 2024 PLANKA Software GmbH
 * Licensed under the Fair Use License: https://github.com/plankanban/planka/blob/master/LICENSE.md
 */

const { getNextPosition, isSelfOrDescendant } = require('../../../utils/wiki-tree');

const hasContentChanged = (record, values) =>
  (values.title !== undefined && values.title !== record.title) ||
  (values.body !== undefined && values.body !== record.body);

// 부모를 바꾸면 새 층 맨 뒤로. 다른 프로젝트·자기 자신·자기 하위면 invalidParent
const buildParentChanges = async (record, parentId) => {
  const pages = await WikiPage.qm.getByProjectId(record.projectId);

  if (
    parentId !== null &&
    (!pages.some((page) => page.id === parentId) || isSelfOrDescendant(pages, record.id, parentId))
  ) {
    throw 'invalidParent';
  }

  return { parentId, position: getNextPosition(pages, parentId) };
};

module.exports = {
  inputs: {
    record: {
      type: 'ref',
      required: true,
    },
    values: {
      type: 'ref',
      required: true,
    },
    baseVersion: {
      type: 'number',
    },
    // 되돌리기: 내용이 지금과 같아도 새 판을 만든다
    shouldCreateRevision: {
      type: 'boolean',
      defaultsTo: false,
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
    versionConflict: {},
  },

  async fn(inputs) {
    const { record, values, baseVersion, actorUser } = inputs;

    let changes = _.pick(values, ['title', 'body', 'othersPermission', 'isArchived']);

    if (values.parentId !== undefined && values.parentId !== record.parentId) {
      changes = {
        ...changes,
        ...(await buildParentChanges(record, values.parentId)),
      };
    }

    if (changes.isArchived !== undefined && changes.isArchived !== record.isArchived) {
      changes = {
        ...changes,
        archivedAt: changes.isArchived ? new Date().toISOString() : null,
      };
    }

    const isRevisioned = inputs.shouldCreateRevision || hasContentChanged(record, values);
    let page = record;

    if (isRevisioned) {
      const nextVersion = baseVersion + 1;

      // version = baseVersion 조건부 갱신으로 비교와 증가를 원자적으로, 판과 한 트랜잭션
      page = await sails.getDatastore().transaction(async (db) => {
        const updated = await WikiPage.qm.updateOne(
          { id: record.id, version: baseVersion },
          { ...changes, version: nextVersion },
          db,
        );

        if (!updated) {
          return null;
        }

        await WikiPageRevision.qm.createOne(
          {
            wikiPageId: updated.id,
            version: nextVersion,
            title: updated.title,
            body: updated.body,
            userId: actorUser.id,
          },
          db,
        );

        return updated;
      });

      if (!page) {
        throw 'versionConflict';
      }
    } else if (!_.isEmpty(changes)) {
      // 오래된 baseVersion 으로 온 저장은 내용이 같아 보여도 받지 않고, 내용(title·body)은 절대 쓰지 않는다
      if (baseVersion !== undefined && baseVersion !== record.version) {
        throw 'versionConflict';
      }

      page = await WikiPage.qm.updateOne({ id: record.id }, _.omit(changes, ['title', 'body']));

      if (!page) {
        throw 'versionConflict';
      }
    }

    const project = await Project.qm.getOneById(page.projectId);

    await sails.helpers.wikiPages.broadcast.with({
      project,
      event: 'wikiPageUpdate',
      data: { item: sails.helpers.wikiPages.presentSummary(page) },
      request: inputs.request,
    });

    // 제목·본문이 바뀐 판만 다시 색인한다(아카이브·권한·위치는 검색 때 거른다)
    if (isRevisioned) {
      sails.helpers.wikiSearch.schedulePage.with({ wikiPageId: page.id });
    }

    return page;
  },
};
