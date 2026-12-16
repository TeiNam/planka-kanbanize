/*!
 * Copyright (c) 2024 PLANKA Software GmbH
 * Licensed under the Fair Use License: https://github.com/plankanban/planka/blob/master/LICENSE.md
 */

import { DEFAULT_INSTANCE_NAME } from '../constants/InstanceName';

export const selectIsSocketDisconnected = ({ socket: { isDisconnected } }) => isDisconnected;

export const selectIsInitializing = ({ common: { isInitializing } }) => isInitializing;

export const selectBootstrap = ({ common: { bootstrap } }) => bootstrap;

// 좌측 상단 로고·로그인 화면·탭 제목에 보일 이름
export const selectInstanceName = (state) =>
  (selectBootstrap(state) || {}).instanceName || DEFAULT_INSTANCE_NAME;

// 위키 본문 의미 검색을 쓸 수 있는지(서버에 임베더·vchord 가 있을 때만)
export const selectIsWikiSearchEnabled = (state) =>
  !!(selectBootstrap(state) || {}).isWikiSearchEnabled;

export const selectOidcBootstrap = (state) => selectBootstrap(state).oidc;

export const selectActiveUsersLimit = (state) => selectBootstrap(state).activeUsersLimit;

export const selectAccessToken = ({ auth: { accessToken } }) => accessToken;

export const selectAuthenticateForm = ({ ui: { authenticateForm } }) => authenticateForm;

export const selectUserCreateForm = ({ ui: { userCreateForm } }) => userCreateForm;

export const selectProjectCreateForm = ({ ui: { projectCreateForm } }) => projectCreateForm;

export const selectSmtpTestState = ({ ui: { smtpTestState } }) => smtpTestState;

export const selectGithubLinkForm = ({ ui: { githubLinkForm } }) => githubLinkForm;

export const selectGithubSyncTokenForm = ({ ui: { githubSyncTokenForm } }) => githubSyncTokenForm;

export default {
  selectIsSocketDisconnected,
  selectIsInitializing,
  selectBootstrap,
  selectInstanceName,
  selectIsWikiSearchEnabled,
  selectOidcBootstrap,
  selectActiveUsersLimit,
  selectAccessToken,
  selectAuthenticateForm,
  selectUserCreateForm,
  selectProjectCreateForm,
  selectSmtpTestState,
  selectGithubLinkForm,
  selectGithubSyncTokenForm,
};
