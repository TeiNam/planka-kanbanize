/*!
 * Copyright (c) 2024 PLANKA Software GmbH
 * Licensed under the Fair Use License: https://github.com/plankanban/planka/blob/master/LICENSE.md
 */

import orderBy from 'lodash/orderBy';
import { createSelector } from 'redux-orm';

import orm from '../orm';
import { selectPath } from './router';
import { selectCurrentUserId } from './users';
import { isLocalId } from '../utils/local-id';
import { assignSeriesColors } from '../utils/calendar-colors';

// 일정 API 의 권한과 같다: 그 프로젝트의 관리자이거나 그 프로젝트에 보드 멤버십이 하나 이상 있어야 만들고 고칠 수 있다.
// 공유 프로젝트를 멤버십 없이 보는 admin 은 일정을 볼 수만 있다(서버가 거절하므로 컨트롤을 보이지 않는다).
const canManageCalendarEvents = (projectModel, userId) =>
  projectModel.hasManagerWithUserId(userId) ||
  projectModel.hasMembershipWithUserIdInAnyBoard(userId);

// startAt 은 ISO 문자열이므로 사전식 정렬이 곧 시간순 정렬과 일치한다.
const getCalendarEventsOfProject = (projectModel, isEditable) =>
  projectModel.calendarEvents
    .orderBy('startAt')
    .toRefArray()
    .map((calendarEvent) => ({
      ...calendarEvent,
      isPersisted: !isLocalId(calendarEvent.id),
      isEditable,
    }));

// 프로젝트별 캘린더 일정 목록 (startAt 정렬) — 조작 가능 여부(isEditable)는 붙이지 않는다
export const makeSelectCalendarEventsByProjectId = () =>
  createSelector(
    orm,
    (_, id) => id,
    ({ Project }, id) => {
      if (!id) {
        return id;
      }

      const projectModel = Project.withId(id);

      if (!projectModel) {
        return projectModel;
      }

      return projectModel.calendarEvents
        .orderBy('startAt')
        .toRefArray()
        .map((calendarEvent) => ({
          ...calendarEvent,
          isPersisted: !isLocalId(calendarEvent.id),
        }));
    },
  );

export const selectCalendarEventsByProjectId = makeSelectCalendarEventsByProjectId();

// 현재 프로젝트의 캘린더 일정 목록 (startAt 정렬) — 경로의 projectId 기반 편의 셀렉터
export const selectCalendarEventsForCurrentProject = createSelector(
  orm,
  (state) => selectPath(state).projectId,
  (state) => selectCurrentUserId(state),
  ({ Project }, id, currentUserId) => {
    if (!id) {
      return id;
    }

    const projectModel = Project.withId(id);

    if (!projectModel) {
      return projectModel;
    }

    return getCalendarEventsOfProject(
      projectModel,
      canManageCalendarEvents(projectModel, currentUserId),
    );
  },
);

// 고른 프로젝트들의 일정(startAt 순). projectIds 는 호출하는 쪽이 고정한 배열이어야 다시 계산하지 않는다.
export const makeSelectCalendarEventsByProjectIds = () =>
  createSelector(
    orm,
    (_, projectIds) => projectIds,
    (state) => selectCurrentUserId(state),
    ({ Project }, projectIds, currentUserId) =>
      orderBy(
        projectIds.flatMap((projectId) => {
          const projectModel = Project.withId(projectId);

          if (!projectModel) {
            return [];
          }

          return getCalendarEventsOfProject(
            projectModel,
            canManageCalendarEvents(projectModel, currentUserId),
          );
        }),
        'startAt',
      ),
  );

export const selectCalendarEventsByProjectIds = makeSelectCalendarEventsByProjectIds();

// 경로의 프로젝트에서 일정을 만들 수 있는가(보드·프로젝트 캘린더의 빈 칸 누르기)
export const selectCanManageCalendarEventsInCurrentProject = createSelector(
  orm,
  (state) => selectPath(state).projectId,
  (state) => selectCurrentUserId(state),
  ({ Project }, id, currentUserId) => {
    const projectModel = id && Project.withId(id);

    return !!projectModel && canManageCalendarEvents(projectModel, currentUserId);
  },
);

// 전체 캘린더에서 고를 수 있는 프로젝트(볼 수 있는 전부, 이름→id 순)와 그 순서로 매긴 색
export const selectCalendarProjectsForCurrentUser = createSelector(
  orm,
  (state) => selectCurrentUserId(state),
  ({ User }, currentUserId) => {
    const userModel = currentUserId && User.withId(currentUserId);

    if (!userModel) {
      return [];
    }

    const projectModels = orderBy(userModel.getProjectsModelArray(), [
      'name',
      ({ id }) => id.length,
      'id',
    ]);

    const colorById = assignSeriesColors(projectModels.map(({ id }) => id));

    // 표시 시간 범위는 전체 캘린더가 고른 프로젝트들의 범위를 합칠 때 쓴다
    return projectModels.map(({ id, name, isHidden, calendarStartHour, calendarEndHour }) => ({
      id,
      name,
      isHidden: !!isHidden,
      color: colorById[id],
      calendarStartHour,
      calendarEndHour,
    }));
  },
);

// 프로젝트 캘린더의 보드(볼 수 있는 보드, position 순)와 그 순서로 매긴 색
export const selectCalendarBoardsForCurrentProject = createSelector(
  orm,
  (state) => selectPath(state).projectId,
  (state) => selectCurrentUserId(state),
  ({ Project, User }, id, currentUserId) => {
    const projectModel = id && Project.withId(id);
    const userModel = currentUserId && User.withId(currentUserId);

    if (!projectModel || !userModel) {
      return [];
    }

    const boardModels = projectModel.getBoardsModelArrayAvailableForUser(userModel);
    const colorById = assignSeriesColors(boardModels.map(({ id: boardId }) => boardId));

    return boardModels.map(({ id: boardId, name }) => ({
      id: boardId,
      name,
      color: colorById[boardId],
    }));
  },
);

// 전체·프로젝트 캘린더의 기간 조회 상태 { params, isFetching, error, dueCards }
export const selectCalendarFetchState = ({ ui: { calendar } }) => calendar;

export const selectCalendarDueCards = ({ ui: { calendar } }) => calendar.dueCards;

export default {
  makeSelectCalendarEventsByProjectId,
  selectCalendarEventsByProjectId,
  selectCalendarEventsForCurrentProject,
  makeSelectCalendarEventsByProjectIds,
  selectCalendarEventsByProjectIds,
  selectCanManageCalendarEventsInCurrentProject,
  selectCalendarProjectsForCurrentUser,
  selectCalendarBoardsForCurrentProject,
  selectCalendarFetchState,
  selectCalendarDueCards,
};
