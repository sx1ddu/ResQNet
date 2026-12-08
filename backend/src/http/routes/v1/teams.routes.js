const express = require('express');
const { z } = require('zod');
const { validate } = require('../../middleware/validate');
const { requirePermission } = require('../../middleware/requirePermission');

const TeamsQuery = z
  .object({
    eligible: z.enum(['true', 'false']).optional(),
    near: z
      .string()
      .regex(/^-?\d+(\.\d+)?,-?\d+(\.\d+)?$/)
      .transform((s) => s.split(',').map(Number))
      .optional(),
  })
  .strict();

function createTeamsRoutes({ teamsController, authenticate }) {
  const router = express.Router();
  router.use(authenticate, requirePermission('team.list'));
  router.get('/', validate({ query: TeamsQuery }), teamsController.list);
  return router;
}

module.exports = { createTeamsRoutes };
