/*!
 * Copyright (c) 2024 PLANKA Software GmbH
 * Licensed under the Fair Use License: https://github.com/plankanban/planka/blob/master/LICENSE.md
 */

import Config from './Config';

const ROOT = `${Config.BASE_PATH}/`;
const LOGIN = `${Config.BASE_PATH}/login`;
const OIDC_CALLBACK = `${Config.BASE_PATH}/oidc-callback`;
const PROJECTS = `${Config.BASE_PATH}/projects/:id`;
const BOARDS = `${Config.BASE_PATH}/boards/:id`;
const BOARDS_METRICS = `${Config.BASE_PATH}/boards/:id/metrics`;
const CARDS = `${Config.BASE_PATH}/cards/:id`;
const CALENDAR = `${Config.BASE_PATH}/calendar`;
const PROJECTS_CALENDAR = `${Config.BASE_PATH}/projects/:id/calendar`;
const PROJECTS_WIKI = `${Config.BASE_PATH}/projects/:id/wiki`;
const PROJECTS_WIKI_PAGE = `${Config.BASE_PATH}/projects/:id/wiki/:pageId`;

export default {
  ROOT,
  LOGIN,
  OIDC_CALLBACK,
  PROJECTS,
  BOARDS,
  BOARDS_METRICS,
  CARDS,
  CALENDAR,
  PROJECTS_CALENDAR,
  PROJECTS_WIKI,
  PROJECTS_WIKI_PAGE,
};
