import React, { useCallback, useEffect, useMemo, useState } from 'react';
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
  const selectCount = useMemo(() => selectors.makeSelectWikiPageCountByProjectId(), []);

  const links = useSelector((state) => selectLinks(state, cardId));
  const linkablePages = useSelector((state) => selectLinkable(state, projectId));
  const archivedIds = useSelector((state) => selectArchivedIds(state, projectId));
  const pageCount = useSelector((state) => selectCount(state, projectId));

  const dispatch = useDispatch();
  const [t] = useTranslation();
  const [isPicking, setIsPicking] = useState(false);

  // 문서 요약이 하나도 없을 때만 한 번 불러온다(검색용)
  useEffect(() => {
    if (projectId && pageCount === 0) {
      dispatch(entryActions.fetchWikiPages(projectId));
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [projectId]);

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
        <Button size="small" className={styles.addButton} onClick={() => setIsPicking(true)}>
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
