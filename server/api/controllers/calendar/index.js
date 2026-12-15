/*!
 * Copyright (c) 2024 PLANKA Software GmbH
 * Licensed under the Fair Use License: https://github.com/plankanban/planka/blob/master/LICENSE.md
 */

/**
 * @swagger
 * /calendar:
 *   get:
 *     summary: Get due cards and calendar events of projects in a date range
 *     description: Retrieves cards with a due date in task lists (sub-columns follow their parent list type) and calendar events overlapping the range, across the requested projects. Only projects and boards the current user can open are included; inaccessible or unknown project IDs are skipped silently. Dates are UTC days and both ends are inclusive.
 *     tags:
 *       - Calendar
 *     operationId: getCalendar
 *     parameters:
 *       - name: projectIds
 *         in: query
 *         required: false
 *         description: Comma-separated project IDs (max 100). Omit to use every project the user can see.
 *         schema:
 *           type: string
 *           example: "1357158568008091264,1357158568008091265"
 *       - name: startDate
 *         in: query
 *         required: true
 *         schema:
 *           type: string
 *           format: date
 *           example: "2026-03-01"
 *       - name: endDate
 *         in: query
 *         required: true
 *         description: Inclusive. The range can span at most 92 days.
 *         schema:
 *           type: string
 *           format: date
 *           example: "2026-03-31"
 *     responses:
 *       200:
 *         description: Calendar items retrieved successfully
 *         content:
 *           application/json:
 *             schema:
 *               type: object
 *               required:
 *                 - items
 *                 - included
 *               properties:
 *                 items:
 *                   type: array
 *                   description: Cards with a due date in the range, ordered by due date
 *                   items:
 *                     $ref: '#/components/schemas/Card'
 *                 included:
 *                   type: object
 *                   required:
 *                     - calendarEvents
 *                     - boards
 *                     - projects
 *                   properties:
 *                     calendarEvents:
 *                       type: array
 *                       items:
 *                         type: object
 *                     boards:
 *                       type: array
 *                       items:
 *                         $ref: '#/components/schemas/Board'
 *                     projects:
 *                       type: array
 *                       description: Projects actually included
 *                       items:
 *                         $ref: '#/components/schemas/Project'
 *       400:
 *         $ref: '#/components/responses/ValidationError'
 *       401:
 *         $ref: '#/components/responses/Unauthorized'
 */

const { idsInput } = require('../../../utils/inputs');

const DAY_MS = 24 * 60 * 60 * 1000;
const MAX_RANGE_DAYS = 92;

const Errors = {
  INVALID_DATE_RANGE: {
    invalidDateRange: `Dates must exist and the range must be between 1 and ${MAX_RANGE_DAYS} days`,
  },
};

// 'YYYY-MM-DD' → UTC 자정 밀리초. 2026-02-30 처럼 없는 날짜는 null.
const parseUtcDate = (value) => {
  const [year, month, day] = value.split('-').map(Number);
  const date = new Date(Date.UTC(year, month - 1, day));

  const isSameDate =
    date.getUTCFullYear() === year && date.getUTCMonth() === month - 1 && date.getUTCDate() === day;

  return isSameDate ? date.getTime() : null;
};

module.exports = {
  inputs: {
    projectIds: idsInput,
    startDate: {
      type: 'string',
      regex: /^\d{4}-\d{2}-\d{2}$/,
      required: true,
    },
    endDate: {
      type: 'string',
      regex: /^\d{4}-\d{2}-\d{2}$/,
      required: true,
    },
  },

  exits: {
    invalidDateRange: {
      responseType: 'badRequest',
    },
  },

  async fn(inputs) {
    const { currentUser } = this.req;

    const startTime = parseUtcDate(inputs.startDate);
    const endTime = parseUtcDate(inputs.endDate);

    if (startTime === null || endTime === null) {
      throw Errors.INVALID_DATE_RANGE;
    }

    const days = (endTime - startTime) / DAY_MS + 1;

    if (days < 1 || days > MAX_RANGE_DAYS) {
      throw Errors.INVALID_DATE_RANGE;
    }

    const { cards, calendarEvents, boards, projects } = await sails.helpers.calendar.getItems.with({
      user: currentUser,
      projectIds: inputs.projectIds && _.uniq(inputs.projectIds.split(',')),
      startAt: new Date(startTime).toISOString(),
      endAt: new Date(endTime + DAY_MS).toISOString(), // 끝날 포함 → 다음 날 00:00Z 미만
    });

    return {
      items: cards,
      included: {
        calendarEvents,
        boards,
        projects,
      },
    };
  },
};
