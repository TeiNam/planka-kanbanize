/*!
 * Copyright (c) 2024 PLANKA Software GmbH
 * Licensed under the Fair Use License: https://github.com/plankanban/planka/blob/master/LICENSE.md
 */

import React, { useCallback, useRef, useState } from 'react';
import PropTypes from 'prop-types';
import { useTranslation } from 'react-i18next';
import { Link } from 'react-router';
import { Button, Icon, Label, Loader } from 'semantic-ui-react';
import { usePopup } from '../../lib/popup';

import Paths from '../../constants/Paths';
import Markdown from '../common/Markdown';
import TimeAgo from '../common/TimeAgo';
import WikiHtmlFrame from './WikiHtmlFrame';
import WikiPageEditor from './WikiPageEditor';
import WikiPageMenu from './WikiPageMenu';
import WikiRevisions from './WikiRevisions';
import WikiAttachments from './WikiAttachments';
import WikiChildPages from './WikiChildPages';
import WikiToc from './WikiToc';
import useWikiPagePermissions from './useWikiPagePermissions';
import useWikiRevisions from './useWikiRevisions';

import styles from './WikiPageView.module.scss';

const Modes = {
  READ: 'READ',
  EDIT: 'EDIT',
  REVISIONS: 'REVISIONS',
};

// 마지막 수정: 이름 · 상대 시각 · 판 N (이름은 가장 최근 판을 만든 사람)
const LastEdited = React.memo(({ page, revisions, usersById }) => {
  const [t] = useTranslation();
  const latest = revisions[0];
  const user = latest && usersById[latest.userId];

  return (
    <div className={styles.meta}>
      {t('common.wikiLastEdited')}
      {user && ` ${user.name} ·`} <TimeAgo date={new Date(page.updatedAt || page.createdAt)} /> ·{' '}
      {t('common.wikiRevisionNumber', { version: page.version })}
    </div>
  );
});

LastEdited.propTypes = {
  page: PropTypes.object.isRequired, // eslint-disable-line react/forbid-prop-types
  revisions: PropTypes.array.isRequired, // eslint-disable-line react/forbid-prop-types
  usersById: PropTypes.object.isRequired, // eslint-disable-line react/forbid-prop-types
};

// Markdown 본문 위에 그 본문의 제목으로 만든 목차를 붙인다
const MarkdownBody = React.memo(({ body }) => {
  const containerRef = useRef(null);

  return (
    <>
      <WikiToc containerRef={containerRef} body={body} />
      <div ref={containerRef}>
        <Markdown>{body}</Markdown>
      </div>
    </>
  );
});

MarkdownBody.propTypes = {
  body: PropTypes.string.isRequired,
};

const PageBody = React.memo(({ page }) => {
  if (!page.isBodyLoaded) {
    return <Loader active inline="centered" />;
  }

  if (page.type === 'html') {
    return <WikiHtmlFrame html={page.body || ''} title={page.title} />;
  }

  return <MarkdownBody body={page.body || ''} />;
});

PageBody.propTypes = {
  page: PropTypes.object.isRequired, // eslint-disable-line react/forbid-prop-types
};

const WikiPageView = React.memo(({ page }) => {
  const [t] = useTranslation();
  const [mode, setMode] = useState(Modes.READ);

  const { canEdit } = useWikiPagePermissions(page);
  const { revisions, usersById, isError } = useWikiRevisions(page.id, page.version);

  const MenuPopup = usePopup(WikiPageMenu, { position: 'bottom right' });

  const handleRead = useCallback(() => setMode(Modes.READ), []);
  const handleRevisionsOpen = useCallback(() => setMode(Modes.REVISIONS), []);

  const isEditable = canEdit && page.type !== 'html' && page.isBodyLoaded;
  const linkedCards = page.linkedCards || [];

  return (
    <article className={styles.wrapper}>
      <header className={styles.header}>
        <div className={styles.titleRow}>
          <h1 className={styles.title}>{page.title}</h1>
          {page.othersPermission === 'read' && (
            <Label basic size="small" className={styles.badge}>
              <Icon name="lock" />
              {t('common.wikiOthersReadOnly')}
            </Label>
          )}
          {page.isArchived && (
            <Label basic size="small" className={styles.badge}>
              {t('common.wikiArchived')}
            </Label>
          )}
          <div className={styles.actions}>
            {isEditable && mode !== Modes.EDIT && (
              <Button
                basic
                size="small"
                content={t('action.edit')}
                onClick={() => setMode(Modes.EDIT)}
              />
            )}
            <MenuPopup pageId={page.id} onRevisionsOpen={handleRevisionsOpen}>
              <Button
                basic
                icon="ellipsis horizontal"
                size="small"
                aria-label={t('common.wikiPageActions')}
              />
            </MenuPopup>
          </div>
        </div>
        <LastEdited page={page} revisions={revisions} usersById={usersById} />
      </header>
      <div
        className={
          page.type === 'html' && mode === Modes.READ ? styles.htmlContent : styles.content
        }
      >
        {mode === Modes.EDIT && <WikiPageEditor page={page} onClose={handleRead} />}
        {mode === Modes.REVISIONS && (
          <WikiRevisions
            page={page}
            revisions={revisions}
            usersById={usersById}
            isError={isError}
            canEdit={canEdit}
            onClose={handleRead}
          />
        )}
        {mode === Modes.READ && <PageBody page={page} />}
      </div>
      <footer className={styles.footer}>
        <WikiChildPages page={page} />
        <WikiAttachments pageId={page.id} canEdit={canEdit} />
        {linkedCards.length > 0 && (
          <section className={styles.linkedCards}>
            <div className={styles.footerHeading}>
              <Icon name="linkify" />
              {t('common.wikiLinkedCards')}
            </div>
            <ul className={styles.linkedCardList}>
              {linkedCards.map((card) => (
                <li key={card.id}>
                  <Link to={Paths.CARDS.replace(':id', card.id)}>{card.name}</Link>
                </li>
              ))}
            </ul>
          </section>
        )}
      </footer>
    </article>
  );
});

WikiPageView.propTypes = {
  page: PropTypes.object.isRequired, // eslint-disable-line react/forbid-prop-types
};

export default WikiPageView;
