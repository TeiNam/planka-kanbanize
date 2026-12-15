/*!
 * Copyright (c) 2024 PLANKA Software GmbH
 * Licensed under the Fair Use License: https://github.com/plankanban/planka/blob/master/LICENSE.md
 */

/**
 * @swagger
 * /holidays:
 *   get:
 *     summary: Get public holidays for a month
 *     description: Retrieves Korean public holidays for a month from the bundled holiday library. Any signed-in user can call it. The same data is also served at /projects/{projectId}/holidays, which additionally requires access to that project.
 *     tags:
 *       - Calendar
 *     operationId: getHolidays
 *     parameters:
 *       - name: year
 *         in: query
 *         required: true
 *         schema:
 *           type: integer
 *           minimum: 1970
 *           maximum: 9999
 *       - name: month
 *         in: query
 *         required: true
 *         schema:
 *           type: integer
 *           minimum: 1
 *           maximum: 12
 *     responses:
 *       200:
 *         description: Holidays retrieved successfully
 *         content:
 *           application/json:
 *             schema:
 *               type: object
 *               required:
 *                 - items
 *               properties:
 *                 items:
 *                   type: array
 *                   items:
 *                     type: object
 *                     properties:
 *                       date:
 *                         type: string
 *                         example: '2026-05-05'
 *                       name:
 *                         type: string
 *       400:
 *         $ref: '#/components/responses/ValidationError'
 *       401:
 *         $ref: '#/components/responses/Unauthorized'
 */

const { idInput } = require('../../../utils/inputs');

const Errors = {
  PROJECT_NOT_FOUND: {
    projectNotFound: 'Project not found',
  },
};

// 프로젝트 관리자이거나 그 프로젝트에 보드 멤버십이 있어야 한다. 아니면 not-found 로 숨긴다.
const checkProjectAccess = async (currentUser, projectId) => {
  // 경로/리소스 조회: 프로젝트가 없으면 not-found (처리 순서: 검증 → 조회 → 멤버십)
  const project = await Project.qm.getOneById(projectId);

  if (!project) {
    throw Errors.PROJECT_NOT_FOUND;
  }

  // 접근 제어: 프로젝트 관리자이거나 프로젝트 내 보드 멤버십 보유. 비멤버는 거부(notFound).
  const isProjectManager = await sails.helpers.users.isProjectManager(currentUser.id, project.id);

  if (!isProjectManager) {
    const boardMemberships = await BoardMembership.qm.getByProjectIdAndUserId(
      project.id,
      currentUser.id,
    );

    if (boardMemberships.length === 0) {
      throw Errors.PROJECT_NOT_FOUND;
    }
  }
};

module.exports = {
  inputs: {
    // 없으면 프로젝트와 상관없이 준다(GET /api/holidays). 있으면 그 프로젝트 권한을 본다.
    projectId: idInput,
    year: {
      type: 'number',
      isInteger: true,
      min: 1970,
      max: 9999,
      required: true,
    },
    month: {
      type: 'number',
      isInteger: true,
      min: 1,
      max: 12,
      required: true,
    },
  },

  exits: {
    projectNotFound: {
      responseType: 'notFound',
    },
  },

  async fn(inputs) {
    const { currentUser } = this.req;

    if (inputs.projectId) {
      await checkProjectAccess(currentUser, inputs.projectId);
    }

    const holidays = await sails.helpers.calendar.fetchHolidays.with({
      year: inputs.year,
      month: inputs.month,
    });

    return {
      items: holidays,
    };
  },
};
