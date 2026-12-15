/*!
 * Copyright (c) 2024 PLANKA Software GmbH
 * Licensed under the Fair Use License: https://github.com/plankanban/planka/blob/master/LICENSE.md
 */

import EntryActionTypes from '../constants/EntryActionTypes';

const updateConfig = (data) => ({
  type: EntryActionTypes.CONFIG_UPDATE,
  payload: {
    data,
  },
});

const handleConfigUpdate = (config) => ({
  type: EntryActionTypes.CONFIG_UPDATE_HANDLE,
  payload: {
    config,
  },
});

const testSmtpConfig = () => ({
  type: EntryActionTypes.SMTP_CONFIG_TEST,
  payload: {},
});

// token: 새 토큰 문자열, 지우려면 null
const updateGithubSyncToken = (token) => ({
  type: EntryActionTypes.GITHUB_SYNC_TOKEN_UPDATE,
  payload: {
    token,
  },
});

export default {
  updateConfig,
  handleConfigUpdate,
  testSmtpConfig,
  updateGithubSyncToken,
};
