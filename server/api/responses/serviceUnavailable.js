/*!
 * Copyright (c) 2024 PLANKA Software GmbH
 * Licensed under the Fair Use License: https://github.com/plankanban/planka/blob/master/LICENSE.md
 */

/**
 * serviceUnavailable.js
 *
 * A custom response.
 *
 * Example usage:
 * ```
 *     return res.serviceUnavailable();
 *     // -or-
 *     return res.serviceUnavailable(optionalData);
 * ```
 *
 * Or with actions2:
 * ```
 *     exits: {
 *       somethingHappened: {
 *         responseType: 'serviceUnavailable'
 *       }
 *     }
 * ```
 *
 * ```
 *     throw 'somethingHappened';
 *     // -or-
 *     throw { somethingHappened: optionalData }
 * ```
 */

/**
 * @swagger
 * components:
 *   responses:
 *     ServiceUnavailable:
 *       description: Request serviceUnavailables with current state of the resource
 *       content:
 *         application/json:
 *           schema:
 *             type: object
 *             required:
 *               - code
 *               - message
 *             properties:
 *               code:
 *                 type: string
 *                 description: Error code
 *                 example: E_SERVICE_UNAVAILABLE
 *               message:
 *                 type: string
 *                 description: Error message
 *                 example: Wiki search is temporarily unavailable
 */

module.exports = function serviceUnavailable(message) {
  const { res } = this;

  return res.status(503).json({
    code: 'E_SERVICE_UNAVAILABLE',
    message,
  });
};
