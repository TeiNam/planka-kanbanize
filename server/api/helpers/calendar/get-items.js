/*!
 * Copyright (c) 2024 PLANKA Software GmbH
 * Licensed under the Fair Use License: https://github.com/plankanban/planka/blob/master/LICENSE.md
 */

// 여러 프로젝트에 걸친 기간 캘린더 데이터(마감일 카드·일정)를 모은다.
// 볼 수 있는 범위는 projects/index 와 같다: 관리자는 프로젝트의 모든 보드, admin 은 공유 프로젝트의 모든 보드,
// 그 밖의 사용자는 멤버 보드만 본다. 요청한 프로젝트 중 못 보는 것과 없는 것은 조용히 뺀다.

// 서브컬럼(parentListId)은 부모 리스트의 타입을 따른다. 부모를 못 찾으면 타입이 없는 것으로 본다(클라이언트와 같음).
const getEffectiveListType = (list, listById) => {
  if (!list.parentListId) {
    return list.type;
  }

  const parentList = listById[list.parentListId];
  return parentList ? parentList.type : null;
};

const getVisibleBoardsAndProjectIds = async (user, isRequested) => {
  const managerProjectIds = await sails.helpers.users.getManagerProjectIds(user.id);

  let sharedProjectIds = [];
  if (user.role === User.Roles.ADMIN) {
    const sharedProjects = await Project.qm.getShared({
      exceptIdOrIds: managerProjectIds,
    });

    sharedProjectIds = sails.helpers.utils.mapRecords(sharedProjects);
  }

  const fullyVisibleProjectIds = [...managerProjectIds, ...sharedProjectIds];

  const boardMemberships = await BoardMembership.qm.getByUserId(user.id);
  const membershipBoardIds = sails.helpers.utils.mapRecords(boardMemberships, 'boardId');

  const membershipBoards = await Board.qm.getByIds(membershipBoardIds, {
    exceptProjectIdOrIds: fullyVisibleProjectIds,
  });

  const requestedFullyVisibleProjectIds = fullyVisibleProjectIds.filter(isRequested);

  const fullyVisibleBoards =
    requestedFullyVisibleProjectIds.length > 0
      ? await Board.qm.getByProjectIds(requestedFullyVisibleProjectIds)
      : [];

  const boards = [
    ...fullyVisibleBoards,
    ...membershipBoards.filter((board) => isRequested(board.projectId)),
  ];

  // 보드가 없는 프로젝트도 관리자·admin 에게는 보이므로 일정을 위해 남긴다
  const projectIds = _.uniq([
    ...requestedFullyVisibleProjectIds,
    ...sails.helpers.utils.mapRecords(boards, 'projectId'),
  ]);

  return { boards, projectIds };
};

const getTaskListIds = async (boards) => {
  if (boards.length === 0) {
    return [];
  }

  const lists = await List.qm.getByBoardIds(sails.helpers.utils.mapRecords(boards));
  const listById = _.keyBy(lists, 'id');

  return lists
    .filter((list) => getEffectiveListType(list, listById) === List.Types.TASK)
    .map(({ id }) => id);
};

module.exports = {
  inputs: {
    user: {
      type: 'ref',
      required: true,
    },
    // 없으면 볼 수 있는 모든 프로젝트
    projectIds: {
      type: 'ref',
    },
    // [startAt, endAt) — ISO 문자열
    startAt: {
      type: 'string',
      required: true,
    },
    endAt: {
      type: 'string',
      required: true,
    },
  },

  async fn(inputs) {
    const requestedProjectIds = inputs.projectIds && new Set(inputs.projectIds);
    const isRequested = (projectId) => !requestedProjectIds || requestedProjectIds.has(projectId);

    const { boards, projectIds } = await getVisibleBoardsAndProjectIds(inputs.user, isRequested);
    const projects = projectIds.length > 0 ? await Project.qm.getByIds(projectIds) : [];

    const range = {
      startAt: inputs.startAt,
      endAt: inputs.endAt,
    };

    const taskListIds = await getTaskListIds(boards);

    const cards =
      taskListIds.length > 0 ? await Card.qm.getByListIdsAndDueDateRange(taskListIds, range) : [];

    const calendarEvents =
      projectIds.length > 0 ? await CalendarEvent.qm.getByProjectIdsInRange(projectIds, range) : [];

    return {
      cards,
      calendarEvents,
      boards,
      projects,
    };
  },
};
