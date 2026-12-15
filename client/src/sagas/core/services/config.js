/*!
 * Copyright (c) 2024 PLANKA Software GmbH
 * Licensed under the Fair Use License: https://github.com/plankanban/planka/blob/master/LICENSE.md
 */

import { call, put } from 'redux-saga/effects';

import request from '../request';
import actions from '../../../actions';
import api from '../../../api';

export function* updateConfig(data) {
  yield put(actions.updateConfig(data));

  let config;
  try {
    ({ item: config } = yield call(request, api.updateConfig, data));
  } catch (error) {
    yield put(actions.updateConfig.failure(error));
    return;
  }

  yield put(actions.updateConfig.success(config));
}

export function* handleConfigUpdate(config) {
  yield put(actions.handleConfigUpdate(config));
}

export function* testSmtpConfig() {
  yield put(actions.testSmtpConfig());

  let logs;
  try {
    ({
      included: { logs },
    } = yield call(request, api.testSmtpConfig));
  } catch (error) {
    yield put(actions.testSmtpConfig.failure(error));
  }

  yield put(actions.testSmtpConfig.success(logs));
}

// 서버가 GitHub 에 확인한 뒤에야 저장하므로 낙관적으로 바꾸지 않는다. 토큰은 요청에만 싣는다.
// 토큰 저장 요청 번호. 창을 닫았다 다시 연 뒤 늦게 온 앞 요청의 결과를 가려내는 데만 쓰고,
// 시계가 뒤로 가도 겹치지 않게 시각 대신 센다.
let lastGithubSyncTokenRequestId = 0;

export function* updateGithubSyncToken(token) {
  lastGithubSyncTokenRequestId += 1;
  const requestId = lastGithubSyncTokenRequestId;

  yield put(actions.updateGithubSyncToken(requestId));

  let config;
  try {
    ({ item: config } = yield call(request, api.updateConfig, { githubSyncToken: token }));
  } catch (error) {
    yield put(actions.updateGithubSyncToken.failure(error, requestId));
    return;
  }

  yield put(actions.updateGithubSyncToken.success(config, requestId));
}

export default {
  updateConfig,
  handleConfigUpdate,
  testSmtpConfig,
  updateGithubSyncToken,
};
