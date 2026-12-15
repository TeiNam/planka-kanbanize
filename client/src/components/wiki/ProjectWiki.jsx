/*!
 * Copyright (c) 2024 PLANKA Software GmbH
 * Licensed under the Fair Use License: https://github.com/plankanban/planka/blob/master/LICENSE.md
 */

import React, { useEffect, useMemo, useRef } from 'react';
import { useDispatch, useSelector } from 'react-redux';
import { useTranslation } from 'react-i18next';
import { Button, Icon } from 'semantic-ui-react';
import { usePopup } from '../../lib/popup';
import { replace } from '../../lib/redux-router';

import selectors from '../../selectors';
import entryActions from '../../entry-actions';
import Paths from '../../constants/Paths';
import WikiTree from './WikiTree';
import WikiPageView from './WikiPageView';
import WikiNewPageStep from './WikiNewPageStep';

import styles from './ProjectWiki.module.scss';

// 프로젝트 위키: 왼쪽 문서 트리 + 오른쪽 문서. 목록은 화면이 열릴 때 받는다(캘린더처럼).
const ProjectWiki = React.memo(() => {
  const selectWikiTreeByProjectId = useMemo(() => selectors.makeSelectWikiTreeByProjectId(), []);

  const { projectId, wikiPageId } = useSelector(selectors.selectPath);
  const tree = useSelector((state) => selectWikiTreeByProjectId(state, projectId));
  const page = useSelector(
    (state) => wikiPageId && selectors.selectWikiPageById(state, wikiPageId),
  );

  const dispatch = useDispatch();
  const [t] = useTranslation();

  const NewPagePopup = usePopup(WikiNewPageStep);

  const firstPageId = tree.active.length > 0 ? tree.active[0].page.id : null;
  const isBodyLoaded = !!page && page.isBodyLoaded;

  useEffect(() => {
    dispatch(entryActions.fetchWikiPages(projectId));
  }, [projectId, dispatch]);

  // 탭을 열면(문서 주소가 없으면) 최상위 첫 문서로 간다
  useEffect(() => {
    if (!wikiPageId && firstPageId) {
      dispatch(
        replace(Paths.PROJECTS_WIKI_PAGE.replace(':id', projectId).replace(':pageId', firstPageId)),
      );
    }
  }, [projectId, wikiPageId, firstPageId, dispatch]);

  // 문서를 열 때마다 상세를 받는다(캐시된 본문은 먼저 보여 주고 연결된 카드 등은 응답으로 갱신).
  // 열린 사이 판이 바뀌어 모델이 본문을 지웠을 때도 다시 받는다
  const fetchedPageIdRef = useRef(null);

  useEffect(() => {
    if (wikiPageId && (fetchedPageIdRef.current !== wikiPageId || !isBodyLoaded)) {
      fetchedPageIdRef.current = wikiPageId;
      dispatch(entryActions.fetchWikiPage(wikiPageId));
    }
  }, [wikiPageId, isBodyLoaded, dispatch]);

  let contentNode;
  if (page) {
    // 문서가 바뀌면 편집·수정 기록 상태를 새로 시작한다
    contentNode = <WikiPageView key={page.id} page={page} />;
  } else if (tree.active.length === 0 && tree.archived.length === 0) {
    contentNode = (
      <div className={styles.empty}>
        <Icon name="book" size="huge" className={styles.emptyIcon} />
        <p className={styles.emptyText}>{t('common.wikiEmpty')}</p>
        <NewPagePopup projectId={projectId}>
          <Button positive size="large">
            <Icon name="plus" />
            {t('common.wikiCreateFirstPage')}
          </Button>
        </NewPagePopup>
      </div>
    );
  } else if (wikiPageId) {
    contentNode = <div className={styles.empty}>{t('common.wikiPageNotFound')}</div>;
  }

  return (
    <div className={styles.wrapper}>
      <WikiTree tree={tree} projectId={projectId} selectedId={wikiPageId} />
      <main className={styles.main}>{contentNode}</main>
    </div>
  );
});

export default ProjectWiki;
