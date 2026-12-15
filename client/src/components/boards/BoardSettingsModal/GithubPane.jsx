/*!
 * Copyright (c) 2024 PLANKA Software GmbH
 * Licensed under the Fair Use License: https://github.com/plankanban/planka/blob/master/LICENSE.md
 */

import React, { useCallback, useMemo } from 'react';
import { useDispatch, useSelector } from 'react-redux';
import { useTranslation } from 'react-i18next';
import { Button, Checkbox, Form, Input, Message, Tab } from 'semantic-ui-react';

import selectors from '../../../selectors';
import entryActions from '../../../entry-actions';
import { useForm } from '../../../hooks';

import styles from './GithubPane.module.scss';

// 서버 오류 메시지 → 번역 키
const ERROR_KEYS_BY_MESSAGE = {
  'GitHub sync not configured': 'common.githubSyncNotConfigured',
  'GitHub token unreadable': 'common.githubSyncTokenUndecryptable',
  'Invalid repository': 'common.githubInvalidRepository',
  'Repository not accessible': 'common.githubRepositoryNotAccessible',
  'Repository archived': 'common.githubRepositoryArchived',
  'Issues disabled': 'common.githubIssuesDisabled',
  'Public repository not confirmed': 'common.githubPublicNotConfirmed',
  'Not enough rights': 'common.notEnoughRights',
};

const getErrorKey = (error) => ERROR_KEYS_BY_MESSAGE[error.message] || 'common.unknownError';

// 주기 작업이 남긴 동기화 문제(board.githubSyncError) → 번역 키
const SYNC_ERROR_KEYS = {
  unauthorized: 'common.githubSyncErrorUnauthorized',
  repositoryNotAccessible: 'common.githubSyncErrorRepositoryNotAccessible',
  repositoryReplaced: 'common.githubSyncErrorRepositoryReplaced',
  repositoryArchived: 'common.githubSyncErrorRepositoryArchived',
  issuesDisabled: 'common.githubSyncErrorIssuesDisabled',
  publicRepositoryNotConfirmed: 'common.githubSyncErrorPublicRepositoryNotConfirmed',
  linkedUserUnavailable: 'common.githubSyncErrorLinkedUserUnavailable',
};

const IDLE_FORM = {
  isSubmitting: false,
  error: null,
};

const GithubPane = React.memo(() => {
  const selectBoardById = useMemo(() => selectors.makeSelectBoardById(), []);
  const selectProjectById = useMemo(() => selectors.makeSelectProjectById(), []);

  const boardId = useSelector((state) => selectors.selectCurrentModal(state).params.id);
  const board = useSelector((state) => selectBoardById(state, boardId));
  // 보드가 속한 프로젝트에 토큰이 있어야 연결할 수 있다(프로젝트 설정 → GitHub)
  const isGithubSyncEnabled = useSelector(
    (state) => !!board && !!(selectProjectById(state, board.projectId) || {}).isGithubSyncTokenSet,
  );
  const githubLinkForm = useSelector(selectors.selectGithubLinkForm);
  // 다른 보드에서 낸 요청의 상태는 이 보드에 보이지 않게 한다
  const { isSubmitting, error } = githubLinkForm.boardId === boardId ? githubLinkForm : IDLE_FORM;

  const dispatch = useDispatch();
  const [t] = useTranslation();

  const [data, handleFieldChange] = useForm(() => ({
    repository: '',
    isPublicConfirmed: false,
  }));

  const repository = data.repository.trim();

  const handleLink = useCallback(() => {
    dispatch(
      entryActions.linkBoardToGithub(boardId, {
        repository,
        isPublicConfirmed: data.isPublicConfirmed,
      }),
    );
  }, [boardId, repository, data.isPublicConfirmed, dispatch]);

  const handleUnlink = useCallback(() => {
    dispatch(entryActions.unlinkBoardFromGithub(boardId));
  }, [boardId, dispatch]);

  const errorMessage = error && <Message error visible content={t(getErrorKey(error))} />;

  // 토큰이 없어도 이미 연결된 보드는 해제할 수 있어야 한다
  if (!board.githubRepository) {
    return (
      <Tab.Pane attached={false} className={styles.wrapper}>
        {isGithubSyncEnabled ? (
          <Form onSubmit={handleLink}>
            <p className={styles.description}>{t('common.githubSyncDescription')}</p>
            <div className={styles.text}>{t('common.githubRepository')}</div>
            <Input
              fluid
              name="repository"
              value={data.repository}
              placeholder="owner/repo"
              maxLength={140}
              className={styles.field}
              onChange={handleFieldChange}
            />
            <div className={styles.field}>
              <Checkbox
                name="isPublicConfirmed"
                checked={data.isPublicConfirmed}
                label={t('common.githubConfirmPublic')}
                onChange={handleFieldChange}
              />
            </div>
            {errorMessage}
            <Button
              positive
              loading={isSubmitting}
              disabled={!repository || isSubmitting}
              content={t('action.githubLinkRepository')}
            />
          </Form>
        ) : (
          <Message info visible content={t('common.githubSyncNotConfigured')} />
        )}
      </Tab.Pane>
    );
  }

  return (
    <Tab.Pane attached={false} className={styles.wrapper}>
      {!isGithubSyncEnabled && (
        <Message info visible content={t('common.githubSyncNotConfigured')} />
      )}
      {board.githubSyncError && (
        <Message
          warning
          visible
          content={t(SYNC_ERROR_KEYS[board.githubSyncError] || 'common.unknownError')}
        />
      )}
      <div className={styles.text}>{t('common.githubRepository')}</div>
      <a
        href={`https://github.com/${board.githubRepository}`}
        target="_blank"
        rel="noopener noreferrer"
        className={styles.repository}
      >
        {board.githubRepository}
      </a>
      <div className={styles.text}>{t('common.githubLastSynced')}</div>
      <div className={styles.field}>
        {board.githubSyncedAt
          ? t('format:longDateTime', {
              value: new Date(board.githubSyncedAt),
              postProcess: 'formatDate',
            })
          : t('common.githubNeverSynced')}
      </div>
      {errorMessage}
      <Button
        negative
        loading={isSubmitting}
        disabled={isSubmitting}
        content={t('action.githubUnlinkRepository')}
        onClick={handleUnlink}
      />
    </Tab.Pane>
  );
});

export default GithubPane;
