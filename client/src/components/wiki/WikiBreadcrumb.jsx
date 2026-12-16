/*!
 * Copyright (c) 2024 PLANKA Software GmbH
 * Licensed under the Fair Use License: https://github.com/plankanban/planka/blob/master/LICENSE.md
 */

import React, { useMemo } from 'react';
import PropTypes from 'prop-types';
import { useSelector } from 'react-redux';
import { useTranslation } from 'react-i18next';
import { Link } from 'react-router';
import { Icon } from 'semantic-ui-react';

import selectors from '../../selectors';
import Paths from '../../constants/Paths';
import { findTreePath } from './wiki-utils';

import styles from './WikiPageView.module.scss';

// 제목 위 상위 문서 경로. 깊이 제한이 없어 깊은 문서에서 지금 위치를 알려 준다(최상위 문서엔 없음)
const WikiBreadcrumb = React.memo(({ page }) => {
  const selectWikiTreeByProjectId = useMemo(() => selectors.makeSelectWikiTreeByProjectId(), []);
  const tree = useSelector((state) => selectWikiTreeByProjectId(state, page.projectId));
  const [t] = useTranslation();

  const ancestors = findTreePath([...tree.active, ...tree.archived], page.id);

  if (ancestors.length === 0) {
    return null;
  }

  return (
    <nav aria-label={t('common.wikiBreadcrumb')}>
      <ol className={styles.breadcrumb}>
        {ancestors.map((ancestor) => (
          <li key={ancestor.id} className={styles.breadcrumbItem}>
            <Link
              to={Paths.PROJECTS_WIKI_PAGE.replace(':id', ancestor.projectId).replace(
                ':pageId',
                ancestor.id,
              )}
              className={styles.breadcrumbLink}
            >
              {ancestor.title}
            </Link>
            <Icon name="angle right" aria-hidden="true" className={styles.breadcrumbSeparator} />
          </li>
        ))}
      </ol>
    </nav>
  );
});

WikiBreadcrumb.propTypes = {
  page: PropTypes.object.isRequired, // eslint-disable-line react/forbid-prop-types
};

export default WikiBreadcrumb;
