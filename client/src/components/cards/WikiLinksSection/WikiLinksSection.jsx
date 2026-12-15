import React, { useCallback, useMemo, useRef, useState } from 'react';
import PropTypes from 'prop-types';
import { useDispatch, useSelector } from 'react-redux';
import { useTranslation } from 'react-i18next';
import { Button, Dropdown, Icon } from 'semantic-ui-react';

import selectors from '../../../selectors';
import entryActions from '../../../entry-actions';
import Paths from '../../../constants/Paths';
import { push } from '../../../lib/redux-router';

import styles from './WikiLinksSection.module.scss';

const WikiLinksSection = React.memo(({ cardId, canEdit }) => {
  const projectId = useSelector((state) => (selectors.selectCurrentProject(state) || {}).id);

  const selectLinks = useMemo(() => selectors.makeSelectCardWikiPageLinksByCardId(), []);
  const selectLinkable = useMemo(() => selectors.makeSelectLinkableWikiPagesByProjectId(), []);
  const selectArchivedIds = useMemo(
    () => selectors.makeSelectEffectivelyArchivedWikiPageIdsByProjectId(),
    [],
  );

  const links = useSelector((state) => selectLinks(state, cardId));
  const linkablePages = useSelector((state) => selectLinkable(state, projectId));
  const archivedIds = useSelector((state) => selectArchivedIds(state, projectId));

  const dispatch = useDispatch();
  const [t] = useTranslation();
  const [isPicking, setIsPicking] = useState(false);
  const isFetchedRef = useRef(false);

  const options = useMemo(() => {
    const linkedIds = new Set(links.map(({ page }) => page.id));

    return linkablePages
      .filter((page) => !linkedIds.has(page.id))
      .map((page) => ({ key: page.id, value: page.id, text: page.title }));
  }, [links, linkablePages]);

  const handleOpen = useCallback(
    (pageId) => {
      dispatch(push(Paths.PROJECTS_WIKI_PAGE.replace(':id', projectId).replace(':pageId', pageId)));
    },
    [projectId, dispatch],
  );

  const handlePick = useCallback(
    (_, { value }) => {
      dispatch(entryActions.createCardWikiPageLink(cardId, value));
      setIsPicking(false);
    },
    [cardId, dispatch],
  );

  const handlePickerClose = useCallback(() => setIsPicking(false), []);

  // ORM 에는 연결된 문서 요약만 있을 수 있어(boards/show) 선택기를 처음 열 때 전체 목록을 받는다.
  // 그래야 검색 후보가 다 보이고, 아카이브된 부모 아래 문서도 아카이브로 판정된다
  const handlePickerOpen = useCallback(() => {
    if (!isFetchedRef.current && projectId) {
      isFetchedRef.current = true;
      dispatch(entryActions.fetchWikiPages(projectId));
    }

    setIsPicking(true);
  }, [projectId, dispatch]);

  if (links.length === 0 && !canEdit) {
    return null;
  }

  return (
    <div className={styles.wrapper}>
      <div className={styles.header}>
        <Icon name="file text outline" className={styles.headerIcon} />
        <span className={styles.headerTitle}>{t('common.wikiRelatedPages')}</span>
      </div>
      {links.map(({ link, page }) => (
        <div key={link.id} className={styles.item}>
          <button type="button" className={styles.itemLink} onClick={() => handleOpen(page.id)}>
            {page.title}
          </button>
          {archivedIds.has(page.id) && (
            <span className={styles.archivedMark}>{t('common.wikiArchived')}</span>
          )}
          {canEdit && (
            <button
              type="button"
              className={styles.removeButton}
              aria-label={t('action.unlinkWikiPage')}
              onClick={() => dispatch(entryActions.deleteCardWikiPageLink(link.id))}
            >
              <Icon name="close" size="small" />
            </button>
          )}
        </div>
      ))}
      {canEdit && isPicking && (
        <Dropdown
          search
          selection
          fluid
          options={options}
          placeholder={t('common.wikiSearchPages')}
          noResultsMessage={t('common.wikiNoPagesToLink')}
          selectOnBlur={false}
          openOnFocus
          defaultOpen
          onChange={handlePick}
          onClose={handlePickerClose}
        />
      )}
      {canEdit && !isPicking && (
        <Button size="small" className={styles.addButton} onClick={handlePickerOpen}>
          <Icon name="plus" />
          {t('action.linkWikiPage')}
        </Button>
      )}
    </div>
  );
});

WikiLinksSection.propTypes = {
  cardId: PropTypes.string.isRequired,
  canEdit: PropTypes.bool.isRequired,
};

export default WikiLinksSection;
