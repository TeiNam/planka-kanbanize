/*!
 * Copyright (c) 2024 PLANKA Software GmbH
 * Licensed under the Fair Use License: https://github.com/plankanban/planka/blob/master/LICENSE.md
 */

import { call, put, select } from 'redux-saga/effects';

import request from '../request';
import requests from '../requests';
import selectors from '../../../selectors';
import actions from '../../../actions';
import api from '../../../api';
import { fetchWikiPage, fetchWikiPages } from './wiki-pages';

export function* handleSocketDisconnect() {
  yield put(actions.handleSocketDisconnect());
}

export function* handleSocketReconnect() {
  const { boardId, projectId, isWikiView, wikiPageId } = yield select(selectors.selectPath);
  const currentUserId = yield select(selectors.selectCurrentUserId);

  yield put(actions.handleSocketReconnect.fetchCore(currentUserId, boardId));

  let bootstrap;
  let config;
  let user;
  let board;
  let webhooks;
  let users;
  let projects;
  let projectManagers;
  let backgroundImages;
  let baseCustomFieldGroups;
  let boards;
  let boardMemberships;
  let labels;
  let lists;
  let cards;
  let cardMemberships;
  let cardLabels;
  let taskLists;
  let tasks;
  let attachments;
  let customFieldGroups;
  let customFields;
  let customFieldValues;
  let notifications;
  let notificationServices;
  let calendarEvents;
  let cardWikiPageLinks;
  let wikiPages;

  try {
    ({ item: bootstrap } = yield call(request, api.getBootstrap));

    ({
      config,
      user,
      board,
      webhooks,
      users,
      projects,
      projectManagers,
      backgroundImages,
      baseCustomFieldGroups,
      boards,
      boardMemberships,
      labels,
      lists,
      cards,
      cardMemberships,
      cardLabels,
      taskLists,
      tasks,
      attachments,
      customFieldGroups,
      customFields,
      customFieldValues,
      notifications,
      notificationServices,
      calendarEvents,
      cardWikiPageLinks,
      wikiPages,
    } = yield call(requests.fetchCore));
  } catch {
    return;
  }

  yield put(
    actions.handleSocketReconnect(
      bootstrap,
      config,
      user,
      board,
      webhooks,
      users,
      projects,
      projectManagers,
      backgroundImages,
      baseCustomFieldGroups,
      boards,
      boardMemberships,
      labels,
      lists,
      cards,
      cardMemberships,
      cardLabels,
      taskLists,
      tasks,
      attachments,
      customFieldGroups,
      customFields,
      customFieldValues,
      notifications,
      notificationServices,
      // 일정 리듀서가 다시 연결 때 일정을 비우고 이것으로 다시 채운다(안 넘기면 보드 캘린더 일정이 사라진다)
      calendarEvents,
      cardWikiPageLinks,
      wikiPages,
    ),
  );

  const isAvailableForCurrentUser = yield select(selectors.isCurrentModalAvailableForCurrentUser);

  if (!isAvailableForCurrentUser) {
    yield put(actions.closeModal());
  }

  // 위키 화면이면 끊긴 사이 바뀐 목록과 열린 문서를 다시 받는다(소켓 이벤트를 놓쳤을 수 있다)
  if (isWikiView) {
    yield call(fetchWikiPages, projectId);

    if (wikiPageId) {
      yield call(fetchWikiPage, wikiPageId);
    }
  }
}

export default {
  handleSocketDisconnect,
  handleSocketReconnect,
};
