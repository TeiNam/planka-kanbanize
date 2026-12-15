/*!
 * Copyright (c) 2024 PLANKA Software GmbH
 * Licensed under the Fair Use License: https://github.com/plankanban/planka/blob/master/LICENSE.md
 */

/* Query methods */

const getByProjectIds = (projectIds) => ProjectGithubSyncToken.find({ projectId: projectIds });

const getOneByProjectId = async (projectId) =>
  (await ProjectGithubSyncToken.findOne({ projectId })) || null;

// 프로젝트마다 하나: 있으면 바꾸고 없으면 만든다(token 은 이미 암호화한 값)
const upsertOne = async (projectId, token) => {
  const updated = await ProjectGithubSyncToken.updateOne({ projectId }).set({ token });

  if (updated) {
    return updated;
  }

  try {
    return await ProjectGithubSyncToken.create({ projectId, token }).fetch();
  } catch (error) {
    // 겹친 저장이 먼저 만들었으면 그 행을 바꾼다
    if (error.code !== 'E_UNIQUE') {
      throw error;
    }

    return ProjectGithubSyncToken.updateOne({ projectId }).set({ token });
  }
};

const deleteOneByProjectId = async (projectId) =>
  (await ProjectGithubSyncToken.destroyOne({ projectId })) || null;

module.exports = {
  getByProjectIds,
  getOneByProjectId,
  upsertOne,
  deleteOneByProjectId,
};
