/*!
 * Copyright (c) 2024 PLANKA Software GmbH
 * Licensed under the Fair Use License: https://github.com/plankanban/planka/blob/master/LICENSE.md
 */

import React from 'react';
import PropTypes from 'prop-types';
import { useTranslation } from 'react-i18next';
import { Link } from 'react-router';

import Paths from '../../constants/Paths';

import styles from './WikiSearchResults.module.scss';

const STATUS_MESSAGE_KEYS = {
  loading: 'common.wikiContentSearching',
  unavailable: 'common.wikiContentSearchUnavailable',
  error: 'common.wikiContentSearchFailed',
};

// 트리 아래 "본문에서 찾은 문서" 묶음. 제목 거르기와 따로, 서버 의미 검색 결과를 가까운 순으로 보인다.
// 트리에 없는 문서(그사이 지워졌거나 아카이브)는 뺀다
const WikiSearchResults = React.memo(({ projectId, status, items, pagesById }) => {
  const [t] = useTranslation();

  if (status === 'idle') {
    return null;
  }

  const results = items.filter(({ wikiPageId }) => pagesById.has(wikiPageId));
  const messageKey =
    status === 'done' && results.length === 0
      ? 'common.wikiNoContentSearchResults'
      : STATUS_MESSAGE_KEYS[status];

  return (
    <section aria-labelledby="wiki-content-search-heading" className={styles.wrapper}>
      <h2 id="wiki-content-search-heading" className={styles.heading}>
        {t('common.wikiContentSearchResults')}
      </h2>
      {results.length > 0 && (
        <ul className={styles.results} aria-busy={status === 'loading'}>
          {results.map(({ wikiPageId, heading, snippet }) => (
            <li key={wikiPageId}>
              <Link
                to={Paths.PROJECTS_WIKI_PAGE.replace(':id', projectId).replace(
                  ':pageId',
                  wikiPageId,
                )}
                className={styles.result}
              >
                <span className={styles.title}>{pagesById.get(wikiPageId).title}</span>
                {heading && <span className={styles.section}>{heading}</span>}
                <span className={styles.snippet}>{snippet}</span>
              </Link>
            </li>
          ))}
        </ul>
      )}
      {/* 낭독기가 바뀐 상태를 읽도록 알림 영역은 늘 두고 안의 문구만 바꾼다 */}
      <div role="status" className={styles.status}>
        {messageKey && t(messageKey)}
      </div>
    </section>
  );
});

WikiSearchResults.propTypes = {
  projectId: PropTypes.string.isRequired,
  status: PropTypes.oneOf(['idle', 'loading', 'done', 'unavailable', 'error']).isRequired,
  items: PropTypes.arrayOf(PropTypes.object).isRequired, // eslint-disable-line react/forbid-prop-types
  pagesById: PropTypes.instanceOf(Map).isRequired,
};

export default WikiSearchResults;
