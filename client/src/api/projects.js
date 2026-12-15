/*!
 * Copyright (c) 2024 PLANKA Software GmbH
 * Licensed under the Fair Use License: https://github.com/plankanban/planka/blob/master/LICENSE.md
 */

import socket from './socket';

/* Actions */

const getProjects = (headers) => socket.get('/projects', undefined, headers);

const createProject = (data, headers) => socket.post('/projects', data, headers);

const getProject = (id, headers) => socket.get(`/projects/${id}`, undefined, headers);

const updateProject = (id, data, headers) => socket.patch(`/projects/${id}`, data, headers);

const deleteProject = (id, headers) => socket.delete(`/projects/${id}`, undefined, headers);

// 토큰은 이 요청 본문에만 싣는다(응답에는 isGithubSyncTokenSet 만 온다)
const updateProjectGithubSyncToken = (id, data, headers) =>
  socket.put(`/projects/${id}/github-sync-token`, data, headers);

const deleteProjectGithubSyncToken = (id, headers) =>
  socket.delete(`/projects/${id}/github-sync-token`, undefined, headers);

export default {
  getProjects,
  createProject,
  getProject,
  updateProject,
  deleteProject,
  updateProjectGithubSyncToken,
  deleteProjectGithubSyncToken,
};
