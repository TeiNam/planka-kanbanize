/*!
 * Copyright (c) 2024 PLANKA Software GmbH
 * Licensed under the Fair Use License: https://github.com/plankanban/planka/blob/master/LICENSE.md
 */

import React, { useCallback, useState } from 'react';
import PropTypes from 'prop-types';
import { useDispatch, useSelector } from 'react-redux';
import { useTranslation } from 'react-i18next';
import { Button, Loader, Message } from 'semantic-ui-react';

import api from '../../api';
import selectors from '../../selectors';
import entryActions from '../../entry-actions';
import Markdown from '../common/Markdown';
import TimeAgo from '../common/TimeAgo';
import WikiHtmlFrame from './WikiHtmlFrame';

import styles from './WikiRevisions.module.scss';

const getUserName = (usersById, userId) => {
  const user = usersById[userId];

  return user ? user.name : '—';
};

// 수정 기록: 판 목록 → 판 읽기 → (편집 권한이면) 이 판으로 되돌리기
const WikiRevisions = React.memo(({ page, revisions, usersById, isError, canEdit, onClose }) => {
  const accessToken = useSelector(selectors.selectAccessToken);

  const dispatch = useDispatch();
  const [t] = useTranslation();

  // { id, revision(본문 포함, 받는 중이면 null), isError }
  const [opened, setOpened] = useState(null);

  const handleRevisionClick = useCallback(
    (id) => {
      setOpened({ id, revision: null, isError: false });

      const headers = accessToken ? { Authorization: `Bearer ${accessToken}` } : undefined;

      api
        .getWikiPageRevision(id, headers)
        .then(({ item }) => {
          setOpened((prev) => (prev && prev.id === id ? { ...prev, revision: item } : prev));
        })
        .catch(() => {
          setOpened((prev) => (prev && prev.id === id ? { ...prev, isError: true } : prev));
        });
    },
    [accessToken],
  );

  const handleRestoreClick = useCallback(() => {
    // 되돌리기도 새 판이다. 그사이 남이 고쳤으면 서버가 409 로 막는다
    dispatch(entryActions.restoreWikiPageRevision(page.id, opened.id, page.version));
    onClose();
  }, [page.id, page.version, opened, dispatch, onClose]);

  if (opened) {
    const { revision } = opened;

    return (
      <section className={styles.wrapper}>
        <div className={styles.toolbar}>
          <Button
            basic
            size="small"
            icon="arrow left"
            content={t('common.wikiRevisions')}
            onClick={() => setOpened(null)}
          />
          {canEdit && revision && revision.version !== page.version && (
            <Button
              positive
              size="small"
              content={t('common.wikiRestoreRevision')}
              onClick={handleRestoreClick}
            />
          )}
        </div>
        {opened.isError && <Message negative content={t('common.wikiRevisionUnavailable')} />}
        {!opened.isError && !revision && <Loader active inline="centered" />}
        {revision && (
          <>
            <h3 className={styles.revisionTitle}>
              {t('common.wikiRevisionNumber', { version: revision.version })} · {revision.title}
            </h3>
            {/* 문서 종류는 바뀌지 않으므로 판이 아니라 문서의 종류로 그린다 */}
            {page.type === 'html' ? (
              <WikiHtmlFrame html={revision.body} title={revision.title} />
            ) : (
              <Markdown>{revision.body}</Markdown>
            )}
          </>
        )}
      </section>
    );
  }

  return (
    <section className={styles.wrapper}>
      <div className={styles.toolbar}>
        <h3 className={styles.heading}>{t('common.wikiRevisions')}</h3>
        <Button basic size="small" content={t('common.wikiBackToPage')} onClick={onClose} />
      </div>
      {isError && <Message negative content={t('common.wikiRevisionUnavailable')} />}
      <ol className={styles.list}>
        {revisions.map((revision) => (
          <li key={revision.id}>
            <button
              type="button"
              className={styles.item}
              onClick={() => handleRevisionClick(revision.id)}
            >
              <span className={styles.version}>
                {t('common.wikiRevisionNumber', { version: revision.version })}
              </span>
              <span>{getUserName(usersById, revision.userId)}</span>
              <span className={styles.time}>
                <TimeAgo date={new Date(revision.createdAt)} />
              </span>
            </button>
          </li>
        ))}
      </ol>
    </section>
  );
});

WikiRevisions.propTypes = {
  page: PropTypes.object.isRequired, // eslint-disable-line react/forbid-prop-types
  revisions: PropTypes.array.isRequired, // eslint-disable-line react/forbid-prop-types
  usersById: PropTypes.object.isRequired, // eslint-disable-line react/forbid-prop-types
  isError: PropTypes.bool.isRequired,
  canEdit: PropTypes.bool.isRequired,
  onClose: PropTypes.func.isRequired,
};

export default WikiRevisions;
