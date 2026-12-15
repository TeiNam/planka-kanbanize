/*!
 * Copyright (c) 2024 PLANKA Software GmbH
 * Licensed under the Fair Use License: https://github.com/plankanban/planka/blob/master/LICENSE.md
 */

import React, { useCallback, useState } from 'react';
import { useDispatch, useSelector } from 'react-redux';
import { useTranslation } from 'react-i18next';
import { Button, Form, Message, Tab } from 'semantic-ui-react';
import { Input } from '../../../lib/custom-ui';

import selectors from '../../../selectors';
import entryActions from '../../../entry-actions';

import styles from './GithubPane.module.scss';

// 서버 오류 메시지 → 번역 키
const ERROR_KEYS_BY_MESSAGE = {
  'Invalid GitHub token': 'common.githubSyncTokenInvalid',
  'GitHub token rejected': 'common.githubSyncTokenRejected',
  'GitHub unavailable': 'common.githubSyncTokenUnchecked',
  'GitHub token set by environment': 'common.githubSyncTokenFromEnvironment',
  'Secret key is the default': 'common.githubSyncTokenNeedsSecretKey',
};

const getErrorKey = (error) => ERROR_KEYS_BY_MESSAGE[error.message] || 'common.unknownError';

// 이슈 동기화 토큰을 넣거나 지운다. 저장한 토큰은 다시 보여주지 않는다(설정 여부만).
const GithubPane = React.memo(() => {
  const config = useSelector(selectors.selectConfig);
  const { isSubmitting, error } = useSelector(selectors.selectGithubSyncTokenForm);

  const dispatch = useDispatch();
  const [t] = useTranslation();
  const [token, setToken] = useState('');

  const cleanToken = token.trim();

  const handleTokenChange = useCallback((_, { value }) => {
    setToken(value);
  }, []);

  // 보낸 토큰은 입력에 남기지 않는다(거절되면 다시 붙여 넣는다)
  const handleSubmit = useCallback(() => {
    dispatch(entryActions.updateGithubSyncToken(cleanToken));
    setToken('');
  }, [cleanToken, dispatch]);

  const handleRemove = useCallback(() => {
    dispatch(entryActions.updateGithubSyncToken(null));
  }, [dispatch]);

  const errorMessage = error && <Message error visible content={t(getErrorKey(error))} />;

  // 저장해 둔 값은 환경변수가 이기거나 풀 수 없어도 지울 수 있다
  const removeButton = config.isGithubSyncTokenStored && (
    <Button
      negative
      type="button"
      disabled={isSubmitting}
      content={t('action.githubRemoveSyncToken')}
      onClick={handleRemove}
    />
  );

  if (config.isGithubSyncTokenFromEnvironment) {
    return (
      <Tab.Pane attached={false} className={styles.wrapper}>
        <Message info visible content={t('common.githubSyncTokenFromEnvironment')} />
        {config.isGithubSyncTokenStored && (
          <>
            <p className={styles.description}>
              {t('common.githubSyncTokenStoredUnderEnvironment')}
            </p>
            {errorMessage}
            <div className={styles.controls}>{removeButton}</div>
          </>
        )}
      </Tab.Pane>
    );
  }

  let statusKey = 'common.githubSyncTokenNotSet';

  if (config.isGithubSyncTokenSet) {
    statusKey = 'common.githubSyncTokenSet';
  } else if (config.isGithubSyncTokenStored) {
    statusKey = 'common.githubSyncTokenUndecryptable';
  }

  return (
    <Tab.Pane attached={false} className={styles.wrapper}>
      <Form onSubmit={handleSubmit}>
        <p className={styles.description}>{t('common.githubSyncTokenDescription')}</p>
        <div className={styles.text}>{t('common.githubSyncToken')}</div>
        <div className={styles.status}>{t(statusKey)}</div>
        {/* 저장된 비밀번호를 자동으로 채워 GitHub 로 보내지 않게 new-password 로 둔다 */}
        <Input.Password
          fluid
          name="githubSyncToken"
          value={token}
          maxLength={255}
          autoComplete="new-password"
          className={styles.field}
          onChange={handleTokenChange}
        />
        {errorMessage}
        <div className={styles.controls}>
          <Button
            positive
            loading={isSubmitting}
            disabled={!cleanToken || isSubmitting}
            content={t('action.save')}
          />
          {removeButton}
        </div>
      </Form>
    </Tab.Pane>
  );
});

export default GithubPane;
