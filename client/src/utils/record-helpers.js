/*!
 * Copyright (c) 2024 PLANKA Software GmbH
 * Licensed under the Fair Use License: https://github.com/plankanban/planka/blob/master/LICENSE.md
 */

import { StaticUserIds } from '../constants/StaticUsers';
import { KanbanListTypes, ListTypes, UserRoles } from '../constants/Enums';

export const isUserStatic = (user) => [StaticUserIds.DELETED].includes(user.id);

export const isUserAdminOrProjectOwner = (user) =>
  [UserRoles.ADMIN, UserRoles.PROJECT_OWNER].includes(user.role);

export const isListArchiveOrTrash = (list) =>
  [ListTypes.ARCHIVE, ListTypes.TRASH].includes(list.type);

export const isListFinite = (list) => KanbanListTypes.includes(list.type);

export const isListKanban = (list) => KanbanListTypes.includes(list.type);

// 카드가 속한 리스트의 실효 타입. 서브컬럼(parentListId)이면 부모 리스트의 타입을 쓴다(서버 캘린더 API 와 같은 규칙).
export const getEffectiveListType = (cardModel) => {
  const listModel = cardModel.list;

  if (!listModel) {
    return null;
  }

  if (listModel.parentListId) {
    return listModel.parentList ? listModel.parentList.type : null;
  }

  return listModel.type;
};
