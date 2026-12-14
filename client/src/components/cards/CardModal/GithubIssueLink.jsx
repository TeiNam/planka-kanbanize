/*!
 * Copyright (c) 2024 PLANKA Software GmbH
 * Licensed under the Fair Use License: https://github.com/plankanban/planka/blob/master/LICENSE.md
 */

import React from 'react';
import PropTypes from 'prop-types';
import { useTranslation } from 'react-i18next';

import styles from './GithubIssueLink.module.scss';

// 카드에 연결된 GitHub 이슈 링크와 상태 반영 대기 표시.
// 반영 대기는 보드가 그 저장소와 동기화 중일 때만 뜻이 있다(연결을 끊으면 영영 반영되지 않는다).
const GithubIssueLink = React.memo(({ githubIssue, isSyncing }) => {
  const [t] = useTranslation();

  if (!githubIssue) {
    return null;
  }

  return (
    <span className={styles.wrapper}>
      <a
        href={`https://github.com/${githubIssue.repository}/issues/${githubIssue.number}`}
        target="_blank"
        rel="noopener noreferrer"
        className={styles.link}
      >
        {`GitHub #${githubIssue.number}`}
      </a>
      {isSyncing && githubIssue.pending && (
        <span className={styles.pending}>{t('common.githubSyncPending')}</span>
      )}
    </span>
  );
});

GithubIssueLink.propTypes = {
  githubIssue: PropTypes.shape({
    repository: PropTypes.string.isRequired,
    number: PropTypes.number.isRequired,
    pending: PropTypes.bool,
  }),
  isSyncing: PropTypes.bool,
};

GithubIssueLink.defaultProps = {
  githubIssue: null,
  isSyncing: false,
};

export default GithubIssueLink;
