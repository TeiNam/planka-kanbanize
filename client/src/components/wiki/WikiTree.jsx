/*!
 * Copyright (c) 2024 PLANKA Software GmbH
 * Licensed under the Fair Use License: https://github.com/plankanban/planka/blob/master/LICENSE.md
 */

import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import PropTypes from 'prop-types';
import classNames from 'classnames';
import { useTranslation } from 'react-i18next';
import { Link } from 'react-router';
import { Button, Icon, Input } from 'semantic-ui-react';
import { usePopup } from '../../lib/popup';

import Paths from '../../constants/Paths';
import WikiNewPageStep from './WikiNewPageStep';
import WikiSearchResults from './WikiSearchResults';
import useWikiSearch from './useWikiSearch';
import useWikiSidebar, { DEFAULT_WIDTH, MAX_WIDTH, MIN_WIDTH, WIDTH_STEP } from './useWikiSidebar';
import { countTreeNodes, filterTreeByTitle, flattenTree } from './wiki-utils';

import styles from './WikiTree.module.scss';

// 검색 중에는 접어 둔 노드도 모두 펼쳐 맞는 문서까지 길을 보여 준다(그동안 노드 접기 버튼은 감춘다)
const NO_COLLAPSED_IDS = new Set();

const TreeNodes = React.memo(
  ({ nodes, projectId, selectedId, isArchived, collapsedIds, onToggle }) => {
    const [t] = useTranslation();

    return (
      <ul className={styles.nodes}>
        {nodes.map(({ page, children }) => {
          const hasChildren = children.length > 0;
          const isExpanded = hasChildren && !collapsedIds.has(page.id);

          return (
            <li key={page.id}>
              <div className={styles.row}>
                {hasChildren && onToggle ? (
                  <button
                    type="button"
                    aria-expanded={isExpanded}
                    aria-label={t('common.wikiToggleChildren', { title: page.title })}
                    className={styles.toggle}
                    onClick={() => onToggle(page.id)}
                  >
                    <Icon fitted name={isExpanded ? 'angle down' : 'angle right'} />
                  </button>
                ) : (
                  <span className={styles.toggleSpacer} />
                )}
                <Link
                  to={Paths.PROJECTS_WIKI_PAGE.replace(':id', projectId).replace(
                    ':pageId',
                    page.id,
                  )}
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
              </div>
              {isExpanded && (
                <TreeNodes
                  nodes={children}
                  projectId={projectId}
                  selectedId={selectedId}
                  isArchived={isArchived}
                  collapsedIds={collapsedIds}
                  onToggle={onToggle}
                />
              )}
            </li>
          );
        })}
      </ul>
    );
  },
);

TreeNodes.propTypes = {
  nodes: PropTypes.array.isRequired, // eslint-disable-line react/forbid-prop-types
  projectId: PropTypes.string.isRequired,
  selectedId: PropTypes.string,
  isArchived: PropTypes.bool.isRequired,
  collapsedIds: PropTypes.instanceOf(Set).isRequired,
  onToggle: PropTypes.func,
};

TreeNodes.defaultProps = {
  selectedId: null,
  onToggle: null,
};

// 사이드바 오른쪽 끝의 너비 핸들: 끌거나 ←/→ 로 조절, 두 번 누르면 기본 너비
const ResizeHandle = React.memo(({ width, onResize }) => {
  const [t] = useTranslation();
  const dragRef = useRef(null);

  const handlePointerDown = useCallback(
    (event) => {
      event.preventDefault();
      dragRef.current = { startX: event.clientX, startWidth: width };
      // HTML 문서 iframe 위를 지나가도 끌기가 끊기지 않게 포인터를 붙잡는다
      event.currentTarget.setPointerCapture(event.pointerId);
    },
    [width],
  );

  const handlePointerMove = useCallback(
    (event) => {
      if (dragRef.current) {
        onResize(dragRef.current.startWidth + event.clientX - dragRef.current.startX);
      }
    },
    [onResize],
  );

  const handlePointerUp = useCallback(() => {
    dragRef.current = null;
  }, []);

  const handleKeyDown = useCallback(
    (event) => {
      if (event.key === 'ArrowLeft' || event.key === 'ArrowRight') {
        event.preventDefault();
        onResize(width + (event.key === 'ArrowRight' ? WIDTH_STEP : -WIDTH_STEP));
      }
    },
    [width, onResize],
  );

  return (
    // 포커스를 받는 separator 는 ARIA 상 조작 가능한 위젯이다(키보드로 너비 조절)
    // eslint-disable-next-line jsx-a11y/no-noninteractive-element-interactions
    <div
      role="separator"
      // eslint-disable-next-line jsx-a11y/no-noninteractive-tabindex
      tabIndex={0}
      aria-orientation="vertical"
      aria-label={t('common.wikiResizeSidebar')}
      aria-valuemin={MIN_WIDTH}
      aria-valuemax={MAX_WIDTH}
      aria-valuenow={width}
      className={styles.resizeHandle}
      onPointerDown={handlePointerDown}
      onPointerMove={handlePointerMove}
      onPointerUp={handlePointerUp}
      onPointerCancel={handlePointerUp}
      onKeyDown={handleKeyDown}
      onDoubleClick={() => onResize(DEFAULT_WIDTH)}
    />
  );
});

ResizeHandle.propTypes = {
  width: PropTypes.number.isRequired,
  onResize: PropTypes.func.isRequired,
};

// 왼쪽 트리: 제목 검색(+ 쓸 수 있으면 본문 의미 검색 결과), 사실상 아카이브가 아닌 문서, 그 아래 접힌 "아카이브 (n)" 묶음.
// 사이드바 자체도 접고 너비를 바꿀 수 있다
const WikiTree = React.memo(({ tree, projectId, selectedId }) => {
  const [t] = useTranslation();
  const { width, isCollapsed, setWidth, toggleCollapsed } = useWikiSidebar();
  const [isArchivedOpened, setIsArchivedOpened] = useState(false);
  const [collapsedIds, setCollapsedIds] = useState(() => new Set());
  const [query, setQuery] = useState('');
  const contentSearch = useWikiSearch(projectId, query);

  const NewPagePopup = usePopup(WikiNewPageStep);

  // 접기·펼치기 버튼은 서로 다른 자리에 그려져 누르는 순간 사라진다. 키보드 포커스를 반대쪽 버튼으로 넘긴다
  const collapseButtonRef = useRef(null);
  const expandButtonRef = useRef(null);
  const isSidebarToggledRef = useRef(false);

  useEffect(() => {
    if (!isSidebarToggledRef.current) {
      return;
    }

    isSidebarToggledRef.current = false;
    const button = (isCollapsed ? expandButtonRef : collapseButtonRef).current;

    if (button) {
      button.focus();
    }
  }, [isCollapsed]);

  const handleSidebarToggle = useCallback(() => {
    isSidebarToggledRef.current = true;
    toggleCollapsed();
  }, [toggleCollapsed]);

  const isSearching = query.trim() !== '';
  const activeNodes = useMemo(() => filterTreeByTitle(tree.active, query), [tree.active, query]);
  const archivedNodes = useMemo(
    () => filterTreeByTitle(tree.archived, query),
    [tree.archived, query],
  );
  // 본문 검색 결과는 아카이브가 아닌 문서만 보인다(서버도 거르지만 그사이 바뀐 것까지)
  const activePagesById = useMemo(
    () => new Map(flattenTree(tree.active).map(({ page }) => [page.id, page])),
    [tree.active],
  );

  const handleToggle = useCallback((id) => {
    setCollapsedIds((prevIds) => {
      const nextIds = new Set(prevIds);

      if (nextIds.has(id)) {
        nextIds.delete(id);
      } else {
        nextIds.add(id);
      }

      return nextIds;
    });
  }, []);

  if (isCollapsed) {
    return (
      <nav aria-label={t('common.wiki')} className={classNames(styles.wrapper, styles.collapsed)}>
        <Button
          ref={expandButtonRef}
          basic
          icon="angle double right"
          size="small"
          aria-expanded={false}
          aria-label={t('common.wikiExpandSidebar')}
          className={styles.sidebarToggle}
          onClick={handleSidebarToggle}
        />
      </nav>
    );
  }

  const nodeCollapsedIds = isSearching ? NO_COLLAPSED_IDS : collapsedIds;
  const nodeToggle = isSearching ? null : handleToggle;
  const isArchivedShown = isArchivedOpened || isSearching;
  const searchPlaceholder = t(
    contentSearch.isEnabled ? 'common.wikiSearchPagesAndContent' : 'common.wikiSearchPages',
  );

  const handleSearchKeyDown = (event) => {
    if (event.key === 'Escape') {
      setQuery('');
    } else if (event.key === 'Enter') {
      contentSearch.submit();
    }
  };

  return (
    <nav aria-label={t('common.wiki')} className={styles.wrapper} style={{ width: `${width}px` }}>
      <div className={styles.body}>
        <div className={styles.headingRow}>
          <div className={styles.heading}>{t('common.wikiPages')}</div>
          <Button
            ref={collapseButtonRef}
            basic
            icon="angle double left"
            size="mini"
            aria-expanded
            aria-label={t('common.wikiCollapseSidebar')}
            className={styles.sidebarToggle}
            onClick={handleSidebarToggle}
          />
        </div>
        <Input
          fluid
          icon="search"
          size="small"
          type="search"
          value={query}
          placeholder={searchPlaceholder}
          aria-label={searchPlaceholder}
          className={styles.search}
          onChange={(_, { value }) => setQuery(value)}
          onKeyDown={handleSearchKeyDown}
        />
        <TreeNodes
          nodes={activeNodes}
          projectId={projectId}
          selectedId={selectedId}
          isArchived={false}
          collapsedIds={nodeCollapsedIds}
          onToggle={nodeToggle}
        />
        {/* 낭독기가 바뀐 내용을 읽도록 알림 영역은 늘 두고 안의 문구만 넣고 뺀다 */}
        <div role="status">
          {isSearching && activeNodes.length === 0 && archivedNodes.length === 0 && (
            <p className={styles.noResults}>
              {t(
                contentSearch.isEnabled
                  ? 'common.wikiNoTitleResults'
                  : 'common.wikiNoSearchResults',
              )}
            </p>
          )}
        </div>
        <WikiSearchResults
          projectId={projectId}
          status={contentSearch.status}
          items={contentSearch.items}
          pagesById={activePagesById}
        />
        <NewPagePopup projectId={projectId}>
          <Button basic size="small" className={styles.newButton}>
            <Icon name="plus" />
            {t('common.wikiNewPage')}
          </Button>
        </NewPagePopup>
        {archivedNodes.length > 0 && (
          <div className={styles.archived}>
            <button
              type="button"
              aria-expanded={isArchivedShown}
              disabled={isSearching}
              className={styles.archivedToggle}
              onClick={() => setIsArchivedOpened(!isArchivedOpened)}
            >
              <Icon name={isArchivedShown ? 'caret down' : 'caret right'} />
              {t('common.wikiArchivedGroup', { count: countTreeNodes(archivedNodes) })}
            </button>
            {isArchivedShown && (
              <TreeNodes
                isArchived
                nodes={archivedNodes}
                projectId={projectId}
                selectedId={selectedId}
                collapsedIds={nodeCollapsedIds}
                onToggle={nodeToggle}
              />
            )}
          </div>
        )}
      </div>
      <ResizeHandle width={width} onResize={setWidth} />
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
