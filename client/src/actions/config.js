/*!
 * Copyright (c) 2024 PLANKA Software GmbH
 * Licensed under the Fair Use License: https://github.com/plankanban/planka/blob/master/LICENSE.md
 */

import ActionTypes from '../constants/ActionTypes';

const updateConfig = (data) => ({
  type: ActionTypes.CONFIG_UPDATE,
  payload: {
    data,
  },
});

updateConfig.success = (config) => ({
  type: ActionTypes.CONFIG_UPDATE__SUCCESS,
  payload: {
    config,
  },
});

updateConfig.failure = (error) => ({
  type: ActionTypes.CONFIG_UPDATE__FAILURE,
  payload: {
    error,
  },
});

const handleConfigUpdate = (config) => ({
  type: ActionTypes.CONFIG_UPDATE_HANDLE,
  payload: {
    config,
  },
});

const testSmtpConfig = () => ({
  type: ActionTypes.SMTP_CONFIG_TEST,
  payload: {},
});

testSmtpConfig.success = (logs) => ({
  type: ActionTypes.SMTP_CONFIG_TEST__SUCCESS,
  payload: {
    logs,
  },
});

testSmtpConfig.failure = (error) => ({
  type: ActionTypes.SMTP_CONFIG_TEST__FAILURE,
  payload: {
    error,
  },
});

// 토큰은 싣지 않는다(리듀서 상태·개발용 로거에 남지 않게). 요청은 saga 가 직접 보낸다.
// requestId 로 창을 닫았다 다시 연 뒤 늦게 온 앞 요청의 결과를 가려낸다.
const updateGithubSyncToken = (requestId) => ({
  type: ActionTypes.GITHUB_SYNC_TOKEN_UPDATE,
  payload: {
    requestId,
  },
});

updateGithubSyncToken.success = (config, requestId) => ({
  type: ActionTypes.GITHUB_SYNC_TOKEN_UPDATE__SUCCESS,
  payload: {
    config,
    requestId,
  },
});

updateGithubSyncToken.failure = (error, requestId) => ({
  type: ActionTypes.GITHUB_SYNC_TOKEN_UPDATE__FAILURE,
  payload: {
    error,
    requestId,
  },
});

export default {
  updateConfig,
  handleConfigUpdate,
  testSmtpConfig,
  updateGithubSyncToken,
};
