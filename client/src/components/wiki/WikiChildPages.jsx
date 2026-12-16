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
import { findTreeNode } from './wiki-utils';

import styles from './WikiPageView.module.scss';

// 문서 본문 아래에 바로 아래 하위 문서만 나열한다(트리와 같은 순서)
const WikiChildPages = React.memo(({ page }) => {
  const selectWikiTreeByProjectId = useMemo(() => selectors.makeSelectWikiTreeByProjectId(), []);
  const tree = useSelector((state) => selectWikiTreeByProjectId(state, page.projectId));
  const [t] = useTranslation();

  const node = findTreeNode([...tree.active, ...tree.archived], page.id);
  const children = node ? node.children : [];

  if (children.length === 0) {
    return null;
  }

  return (
    <section>
      <div className={styles.footerHeading}>
        <Icon name="sitemap" />
        {t('common.wikiChildPages')}
      </div>
      <ul className={styles.childList}>
        {children.map(({ page: child }) => (
          <li key={child.id}>
            <Link
              to={Paths.PROJECTS_WIKI_PAGE.replace(':id', child.projectId).replace(
                ':pageId',
                child.id,
              )}
              className={styles.childCard}
            >
              <Icon
                name={child.type === 'html' ? 'code' : 'file alternate outline'}
                className={styles.childIcon}
              />
              <span className={styles.childTitle}>{child.title}</span>
            </Link>
          </li>
        ))}
      </ul>
    </section>
  );
});

WikiChildPages.propTypes = {
  page: PropTypes.object.isRequired, // eslint-disable-line react/forbid-prop-types
};

export default WikiChildPages;
