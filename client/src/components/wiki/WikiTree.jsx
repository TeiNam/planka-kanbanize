/*!
 * Copyright (c) 2024 PLANKA Software GmbH
 * Licensed under the Fair Use License: https://github.com/plankanban/planka/blob/master/LICENSE.md
 */

import React, { useState } from 'react';
import PropTypes from 'prop-types';
import classNames from 'classnames';
import { useTranslation } from 'react-i18next';
import { Link } from 'react-router';
import { Button, Icon } from 'semantic-ui-react';
import { usePopup } from '../../lib/popup';

import Paths from '../../constants/Paths';
import WikiNewPageStep from './WikiNewPageStep';
import { countTreeNodes } from './wiki-utils';

import styles from './WikiTree.module.scss';

const TreeNodes = React.memo(({ nodes, projectId, selectedId, isArchived }) => (
  <ul className={styles.nodes}>
    {nodes.map(({ page, children }) => (
      <li key={page.id}>
        <Link
          to={Paths.PROJECTS_WIKI_PAGE.replace(':id', projectId).replace(':pageId', page.id)}
          aria-current={page.id === selectedId ? 'page' : undefined}
          className={classNames(
            styles.link,
            page.id === selectedId && styles.linkActive,
            isArchived && styles.linkArchived,
          )}
        >
          <Icon name={page.type === 'html' ? 'code' : 'file alternate outline'} />
          <span className={styles.title}>{page.title}</span>
        </Link>
        {children.length > 0 && (
          <TreeNodes
            nodes={children}
            projectId={projectId}
            selectedId={selectedId}
            isArchived={isArchived}
          />
        )}
      </li>
    ))}
  </ul>
));

TreeNodes.propTypes = {
  nodes: PropTypes.array.isRequired, // eslint-disable-line react/forbid-prop-types
  projectId: PropTypes.string.isRequired,
  selectedId: PropTypes.string,
  isArchived: PropTypes.bool.isRequired,
};

TreeNodes.defaultProps = {
  selectedId: null,
};

// 왼쪽 트리: 사실상 아카이브가 아닌 문서, 그 아래 접힌 "아카이브 (n)" 묶음
const WikiTree = React.memo(({ tree, projectId, selectedId }) => {
  const [t] = useTranslation();
  const [isArchivedOpened, setIsArchivedOpened] = useState(false);

  const NewPagePopup = usePopup(WikiNewPageStep);

  return (
    <nav aria-label={t('common.wiki')} className={styles.wrapper}>
      <div className={styles.heading}>{t('common.wikiPages')}</div>
      <TreeNodes
        nodes={tree.active}
        projectId={projectId}
        selectedId={selectedId}
        isArchived={false}
      />
      <NewPagePopup projectId={projectId}>
        <Button basic size="small" className={styles.newButton}>
          <Icon name="plus" />
          {t('common.wikiNewPage')}
        </Button>
      </NewPagePopup>
      {tree.archived.length > 0 && (
        <div className={styles.archived}>
          <button
            type="button"
            aria-expanded={isArchivedOpened}
            className={styles.archivedToggle}
            onClick={() => setIsArchivedOpened(!isArchivedOpened)}
          >
            <Icon name={isArchivedOpened ? 'caret down' : 'caret right'} />
            {t('common.wikiArchivedGroup', { count: countTreeNodes(tree.archived) })}
          </button>
          {isArchivedOpened && (
            <TreeNodes
              isArchived
              nodes={tree.archived}
              projectId={projectId}
              selectedId={selectedId}
            />
          )}
        </div>
      )}
    </nav>
  );
});

WikiTree.propTypes = {
  tree: PropTypes.object.isRequired, // eslint-disable-line react/forbid-prop-types
  projectId: PropTypes.string.isRequired,
  selectedId: PropTypes.string,
};

WikiTree.defaultProps = {
  selectedId: null,
};

export default WikiTree;
