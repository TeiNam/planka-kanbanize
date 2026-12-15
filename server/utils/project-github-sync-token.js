/**
 * 프로젝트 GitHub 토큰 넣기·지우기 컨트롤러가 함께 쓰는 권한 확인.
 * 넣기·지우기는 그 프로젝트 매니저만. 볼 수 있는(보드 멤버, 공유 프로젝트의 서버 admin) 사용자는 403, 볼 수 없으면 404.
 */

const Errors = {
  PROJECT_NOT_FOUND: {
    projectNotFound: 'Project not found',
  },
  NOT_ENOUGH_RIGHTS: {
    notEnoughRights: 'Not enough rights',
  },
};

const getManagedProject = async (projectId, currentUser) => {
  const project = await Project.qm.getOneById(projectId);

  if (!project) {
    throw Errors.PROJECT_NOT_FOUND;
  }

  if (await sails.helpers.users.isProjectManager(currentUser.id, project.id)) {
    return project;
  }

  const boardMemberships = await BoardMembership.qm.getByProjectIdAndUserId(
    project.id,
    currentUser.id,
  );
  const isVisible =
    boardMemberships.length > 0 ||
    (currentUser.role === User.Roles.ADMIN && !project.ownerProjectManagerId);

  throw isVisible ? Errors.NOT_ENOUGH_RIGHTS : Errors.PROJECT_NOT_FOUND;
};

module.exports = {
  getManagedProject,
};
