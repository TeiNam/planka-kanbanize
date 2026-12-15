/*!
 * Copyright (c) 2024 PLANKA Software GmbH
 * Licensed under the Fair Use License: https://github.com/plankanban/planka/blob/master/LICENSE.md
 */

/**
 * 위키 권한 판정(순수 함수). 관리자 여부는 호출하는 쪽이 getAccess 로 구해 넘긴다.
 */

// 관리자·작성자는 늘, 다른 멤버는 edit 문서만 고칠 수 있다
const canEditWikiPage = ({ page, userId, isManager }) =>
  Boolean(isManager) ||
  (page.creatorUserId != null && page.creatorUserId === userId) ||
  page.othersPermission === 'edit';

// 삭제·권한 바꾸기는 관리자와 작성자만
const canDeleteWikiPage = ({ page, userId, isManager }) =>
  Boolean(isManager) || (page.creatorUserId != null && page.creatorUserId === userId);

const canChangeWikiPagePermission = canDeleteWikiPage;

module.exports = {
  canEditWikiPage,
  canDeleteWikiPage,
  canChangeWikiPagePermission,
};
