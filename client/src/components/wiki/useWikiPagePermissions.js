/*!
 * Copyright (c) 2024 PLANKA Software GmbH
 * Licensed under the Fair Use License: https://github.com/plankanban/planka/blob/master/LICENSE.md
 */

import { useSelector } from 'react-redux';

import selectors from '../../selectors';
import {
  canChangeWikiPagePermission,
  canDeleteWikiPage,
  canEditWikiPage,
} from '../../utils/wiki-permissions';

// 설계 3절 권한 표. 관리자는 프로젝트 관리자(공유 프로젝트면 서버 관리자 포함)
const useWikiPagePermissions = (page) => {
  const userId = useSelector(selectors.selectCurrentUserId);
  const isManager = useSelector((state) =>
    selectors.selectIsProjectWithIdExternalAccessibleForCurrentUser(state, page && page.projectId),
  );

  if (!page) {
    return { canEdit: false, canDelete: false, canChangePermission: false };
  }

  const params = { page, userId, isManager };

  return {
    canEdit: canEditWikiPage(params),
    canDelete: canDeleteWikiPage(params),
    canChangePermission: canChangeWikiPagePermission(params),
  };
};

export default useWikiPagePermissions;
