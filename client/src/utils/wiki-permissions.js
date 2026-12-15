/*!
 * Copyright (c) 2024 PLANKA Software GmbH
 * Licensed under the Fair Use License: https://github.com/plankanban/planka/blob/master/LICENSE.md
 */

// 서버 utils/wiki-permissions 와 같은 규칙. isManager 는 호출하는 쪽이
// project.isExternalAccessibleForUser(user) 로 구해 넘긴다.

// 관리자·작성자는 늘, 다른 멤버는 edit 문서만 고칠 수 있다
export const canEditWikiPage = ({ page, userId, isManager }) =>
  Boolean(isManager) ||
  (page.creatorUserId != null && page.creatorUserId === userId) ||
  page.othersPermission === 'edit';

// 삭제·권한 바꾸기는 관리자와 작성자만
export const canDeleteWikiPage = ({ page, userId, isManager }) =>
  Boolean(isManager) || (page.creatorUserId != null && page.creatorUserId === userId);

export const canChangeWikiPagePermission = canDeleteWikiPage;
