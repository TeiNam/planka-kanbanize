/*!
 * Copyright (c) 2024 PLANKA Software GmbH
 * Licensed under the Fair Use License: https://github.com/plankanban/planka/blob/master/LICENSE.md
 */

import orderBy from 'lodash/orderBy';
import { createSelector } from 'redux-orm';

import orm from '../orm';

const sortByPosition = (pages) => orderBy(pages, ['position', 'id']);

// 부모가 사라졌거나 닿을 수 없는 문서는 최상위로 본다. 순환은 끊는다.
const buildTree = (pages) => {
  const byId = new Map(pages.map((page) => [page.id, page]));
  const childrenByParent = new Map();
  const roots = [];

  pages.forEach((page) => {
    if (page.parentId && byId.has(page.parentId)) {
      childrenByParent.set(page.parentId, [...(childrenByParent.get(page.parentId) || []), page]);
    } else {
      roots.push(page);
    }
  });

  const toNode = (page, visited) => ({
    page,
    children: sortByPosition(childrenByParent.get(page.id) || [])
      .filter((child) => !visited.has(child.id))
      .map((child) => toNode(child, new Set([...visited, child.id]))),
  });

  return sortByPosition(roots).map((page) => toNode(page, new Set([page.id])));
};

// 조상 중 하나라도 아카이브면 그 문서도 사실상 아카이브다
const getEffectivelyArchivedIds = (pages) => {
  const byId = new Map(pages.map((page) => [page.id, page]));

  const isArchived = (page, visited = new Set()) => {
    if (page.isArchived) {
      return true;
    }

    const parent = byId.get(page.parentId);

    if (!parent || visited.has(parent.id)) {
      return false;
    }

    return isArchived(parent, new Set([...visited, page.id]));
  };

  return new Set(pages.filter((page) => isArchived(page)).map((page) => page.id));
};

// 아카이브 표시가 붙은 노드를 트리에서 잘라 내고, 잘린 하위 트리의 꼭대기는 archived 로 모은다
const splitArchived = (nodes, archivedIds) =>
  nodes.reduce(
    (result, node) => {
      if (archivedIds.has(node.page.id)) {
        return { ...result, archived: [...result.archived, node] };
      }

      const children = splitArchived(node.children, archivedIds);

      return {
        active: [...result.active, { ...node, children: children.active }],
        archived: [...result.archived, ...children.archived],
      };
    },
    { active: [], archived: [] },
  );

const getPagesByProjectId = (WikiPage, projectId) => WikiPage.filter({ projectId }).toRefArray();

// { active, archived } 트리. 아카이브된 문서(어느 깊이든)는 그 하위를 매단 채 archived 로 간다
export const makeSelectWikiTreeByProjectId = () =>
  createSelector(
    orm,
    (_, projectId) => projectId,
    ({ WikiPage }, projectId) => {
      const pages = getPagesByProjectId(WikiPage, projectId);
      const archivedIds = new Set(pages.filter((page) => page.isArchived).map((page) => page.id));

      return splitArchived(buildTree(pages), archivedIds);
    },
  );

// 카드에 연결할 후보: 사실상 아카이브가 아닌 문서
export const makeSelectLinkableWikiPagesByProjectId = () =>
  createSelector(
    orm,
    (_, projectId) => projectId,
    ({ WikiPage }, projectId) => {
      const pages = getPagesByProjectId(WikiPage, projectId);
      const archivedIds = getEffectivelyArchivedIds(pages);

      return sortByPosition(pages.filter((page) => !archivedIds.has(page.id)));
    },
  );

// 사실상 아카이브된 문서 id 집합(카드 창의 "아카이브됨" 표시용)
export const makeSelectEffectivelyArchivedWikiPageIdsByProjectId = () =>
  createSelector(
    orm,
    (_, projectId) => projectId,
    ({ WikiPage }, projectId) =>
      getEffectivelyArchivedIds(getPagesByProjectId(WikiPage, projectId)),
  );

export const selectWikiPageById = createSelector(
  orm,
  (_, id) => id,
  ({ WikiPage }, id) => {
    const wikiPageModel = WikiPage.withId(id);

    return wikiPageModel ? wikiPageModel.ref : null;
  },
);

export const makeSelectAttachmentsByWikiPageId = () =>
  createSelector(
    orm,
    (_, id) => id,
    ({ WikiPageAttachment }, id) =>
      orderBy(WikiPageAttachment.filter({ wikiPageId: id }).toRefArray(), ['createdAt', 'id']),
  );

// 문서가 아직 없는(접근 불가 등) 연결은 뺀다
export const makeSelectCardWikiPageLinksByCardId = () =>
  createSelector(
    orm,
    (_, cardId) => cardId,
    ({ CardWikiPageLink, WikiPage }, cardId) =>
      CardWikiPageLink.filter({ cardId })
        .toRefArray()
        .flatMap((link) => {
          const wikiPageModel = WikiPage.withId(link.wikiPageId);

          return wikiPageModel ? [{ link, page: wikiPageModel.ref }] : [];
        }),
  );

export default {
  makeSelectWikiTreeByProjectId,
  makeSelectLinkableWikiPagesByProjectId,
  makeSelectEffectivelyArchivedWikiPageIdsByProjectId,
  selectWikiPageById,
  makeSelectAttachmentsByWikiPageId,
  makeSelectCardWikiPageLinksByCardId,
};
