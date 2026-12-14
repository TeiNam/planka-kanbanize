/*!
 * Copyright (c) 2024 PLANKA Software GmbH
 * Licensed under the Fair Use License: https://github.com/plankanban/planka/blob/master/LICENSE.md
 */

/**
 * Board.js
 *
 * @description :: A model definition represents a database table/collection.
 * @docs        :: https://sailsjs.com/docs/concepts/models-and-orm/models
 */

/**
 * @swagger
 * components:
 *   schemas:
 *     Board:
 *       type: object
 *       required:
 *         - id
 *         - projectId
 *         - position
 *         - name
 *         - defaultView
 *         - defaultCardType
 *         - limitCardTypesToDefaultOne
 *         - alwaysDisplayCardCreator
 *         - displayCardAges
 *         - expandTaskListsByDefault
 *         - createdAt
 *         - updatedAt
 *       properties:
 *         id:
 *           type: string
 *           description: Unique identifier for the board
 *           example: "1357158568008091264"
 *         projectId:
 *           type: string
 *           description: ID of the project the board belongs to
 *           example: "1357158568008091265"
 *         position:
 *           type: number
 *           description: Position of the board within the project
 *           example: 65536
 *         name:
 *           type: string
 *           description: Name/title of the board
 *           example: Development Board
 *         defaultView:
 *           type: string
 *           enum: [kanban, grid, list]
 *           default: kanban
 *           description: Default view for the board
 *           example: kanban
 *         defaultCardType:
 *           type: string
 *           enum: [project, story]
 *           default: project
 *           description: Default card type for new cards
 *           example: project
 *         limitCardTypesToDefaultOne:
 *           type: boolean
 *           default: false
 *           description: Whether to limit card types to default one
 *           example: false
 *         alwaysDisplayCardCreator:
 *           type: boolean
 *           default: false
 *           description: Whether to always display the card creator
 *           example: false
 *         displayCardAges:
 *           type: boolean
 *           default: false
 *           description: Whether to display card ages
 *           example: false
 *         expandTaskListsByDefault:
 *           type: boolean
 *           default: false
 *           description: Whether to expand task lists by default
 *           example: false
 *         cardPrefixEnabled:
 *           type: boolean
 *           default: false
 *           description: Whether to auto-prepend an incrementing prefix to new card names
 *           example: false
 *         cardPrefix:
 *           type: string
 *           nullable: true
 *           description: Prefix text prepended to new card names (e.g. "DB" → "[DB-01] ...")
 *           example: DB
 *         cardPrefixNextNumber:
 *           type: number
 *           default: 1
 *           description: Next sequential number to assign to a prefixed card
 *           example: 1
 *         githubRepository:
 *           type: string
 *           nullable: true
 *           description: Linked GitHub repository (owner/repo) for issue sync
 *           example: octocat/hello-world
 *         githubLinkedAt:
 *           type: string
 *           format: date-time
 *           nullable: true
 *           description: When the board was linked to the GitHub repository
 *         githubSyncedAt:
 *           type: string
 *           format: date-time
 *           nullable: true
 *           description: Start time of the last successful GitHub sync
 *         githubLinkedByUserId:
 *           type: string
 *           nullable: true
 *           description: ID of the user who linked the repository (acts on synced card moves)
 *         githubRepositoryId:
 *           type: string
 *           nullable: true
 *           description: GitHub ID of the linked repository (detects a different repository reusing the name)
 *         githubPublicConfirmed:
 *           type: boolean
 *           default: false
 *           description: Whether publishing card content publicly was agreed to when linking
 *         githubSyncError:
 *           type: string
 *           enum: [unauthorized, repositoryNotAccessible, repositoryReplaced, repositoryArchived, issuesDisabled, publicRepositoryNotConfirmed, linkedUserUnavailable]
 *           nullable: true
 *           description: Problem found by the last GitHub sync. All but linkedUserUnavailable pause the sync
 *         createdAt:
 *           type: string
 *           format: date-time
 *           nullable: true
 *           description: When the board was created
 *           example: 2024-01-01T00:00:00.000Z
 *         updatedAt:
 *           type: string
 *           format: date-time
 *           nullable: true
 *           description: When the board was last updated
 *           example: 2024-01-01T00:00:00.000Z
 */

const Card = require('./Card');

const Views = {
  KANBAN: 'kanban',
  GRID: 'grid',
  LIST: 'list',
};

const ImportTypes = {
  TRELLO: 'trello',
};

const WipLimitModes = {
  WARN: 'warn',
  BLOCK: 'block',
};

// 주기 작업이 저장소·연결 상태를 확인하다 만난 문제(github_sync_error)
const GithubSyncErrors = {
  UNAUTHORIZED: 'unauthorized',
  REPOSITORY_NOT_ACCESSIBLE: 'repositoryNotAccessible',
  REPOSITORY_REPLACED: 'repositoryReplaced',
  REPOSITORY_ARCHIVED: 'repositoryArchived',
  ISSUES_DISABLED: 'issuesDisabled',
  PUBLIC_REPOSITORY_NOT_CONFIRMED: 'publicRepositoryNotConfirmed',
  LINKED_USER_UNAVAILABLE: 'linkedUserUnavailable',
};

module.exports = {
  Views,
  ImportTypes,
  WipLimitModes,
  GithubSyncErrors,

  attributes: {
    //  ╔═╗╦═╗╦╔╦╗╦╔╦╗╦╦  ╦╔═╗╔═╗
    //  ╠═╝╠╦╝║║║║║ ║ ║╚╗╔╝║╣ ╚═╗
    //  ╩  ╩╚═╩╩ ╩╩ ╩ ╩ ╚╝ ╚═╝╚═╝

    position: {
      type: 'number',
      required: true,
    },
    name: {
      type: 'string',
      required: true,
    },
    defaultView: {
      type: 'string',
      isIn: Object.values(Views),
      defaultsTo: Views.KANBAN,
      columnName: 'default_view',
    },
    defaultCardType: {
      type: 'string',
      isIn: Object.values(Card.Types),
      defaultsTo: Card.Types.PROJECT,
      columnName: 'default_card_type',
    },
    limitCardTypesToDefaultOne: {
      type: 'boolean',
      defaultsTo: false,
      columnName: 'limit_card_types_to_default_one',
    },
    alwaysDisplayCardCreator: {
      type: 'boolean',
      defaultsTo: false,
      columnName: 'always_display_card_creator',
    },
    displayCardAges: {
      type: 'boolean',
      defaultsTo: false,
      columnName: 'display_card_ages',
    },
    expandTaskListsByDefault: {
      type: 'boolean',
      defaultsTo: false,
      columnName: 'expand_task_lists_by_default',
    },
    systemWipLimit: {
      type: 'number',
      allowNull: true,
      columnName: 'system_wip_limit',
    },
    wipLimitMode: {
      type: 'string',
      isIn: Object.values(WipLimitModes),
      defaultsTo: WipLimitModes.WARN,
      columnName: 'wip_limit_mode',
    },
    isSwimLanesEnabled: {
      type: 'boolean',
      defaultsTo: false,
      columnName: 'is_swim_lanes_enabled',
    },
    isExpediteLaneEnabled: {
      type: 'boolean',
      defaultsTo: false,
      columnName: 'is_expedite_lane_enabled',
    },
    expediteWipLimit: {
      type: 'number',
      defaultsTo: 1,
      columnName: 'expedite_wip_limit',
    },
    cardPrefixEnabled: {
      type: 'boolean',
      defaultsTo: false,
      columnName: 'card_prefix_enabled',
    },
    cardPrefix: {
      type: 'string',
      allowNull: true,
      columnName: 'card_prefix',
    },
    cardPrefixNextNumber: {
      type: 'number',
      defaultsTo: 1,
      columnName: 'card_prefix_next_number',
    },
    githubRepository: {
      type: 'string',
      allowNull: true,
      columnName: 'github_repository',
    },
    githubLinkedAt: {
      type: 'ref',
      columnName: 'github_linked_at',
    },
    githubSyncedAt: {
      type: 'ref',
      columnName: 'github_synced_at',
    },
    githubRepositoryId: {
      type: 'string',
      allowNull: true,
      columnName: 'github_repository_id',
    },
    githubPublicConfirmed: {
      type: 'boolean',
      defaultsTo: false,
      columnName: 'github_public_confirmed',
    },
    githubSyncError: {
      type: 'string',
      isIn: Object.values(GithubSyncErrors),
      allowNull: true,
      columnName: 'github_sync_error',
    },

    //  ╔═╗╔╦╗╔╗ ╔═╗╔╦╗╔═╗
    //  ║╣ ║║║╠╩╗║╣  ║║╚═╗
    //  ╚═╝╩ ╩╚═╝╚═╝═╩╝╚═╝

    //  ╔═╗╔═╗╔═╗╔═╗╔═╗╦╔═╗╔╦╗╦╔═╗╔╗╔╔═╗
    //  ╠═╣╚═╗╚═╗║ ║║  ║╠═╣ ║ ║║ ║║║║╚═╗
    //  ╩ ╩╚═╝╚═╝╚═╝╚═╝╩╩ ╩ ╩ ╩╚═╝╝╚╝╚═╝

    projectId: {
      model: 'Project',
      required: true,
      columnName: 'project_id',
    },
    githubLinkedByUserId: {
      model: 'User',
      columnName: 'github_linked_by_user_id',
    },
    memberUsers: {
      collection: 'User',
      via: 'boardId',
      through: 'BoardMembership',
    },
    lists: {
      collection: 'List',
      via: 'boardId',
    },
    labels: {
      collection: 'Label',
      via: 'boardId',
    },
    swimLanes: {
      collection: 'SwimLane',
      via: 'boardId',
    },
    commitmentPoints: {
      collection: 'CommitmentPoint',
      via: 'boardId',
    },
    classesOfService: {
      collection: 'ClassOfService',
      via: 'boardId',
    },
    decorators: {
      collection: 'Decorator',
      via: 'boardId',
    },
  },
};
