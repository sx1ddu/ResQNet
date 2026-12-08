const express = require('express');
const { createHealthRoutes } = require('./health.routes');
const { createAuthRoutes } = require('./auth.routes');
const { createIncidentsRoutes } = require('./incidents.routes');
const { createTeamsRoutes } = require('./teams.routes');
const { createFacilitiesRoutes } = require('./facilities.routes');
const { createVerificationRoutes } = require('./verification.routes');
const { createFilesRoutes } = require('./files.routes');
const { createAlertsRoutes } = require('./alerts.routes');
const { createAiRoutes } = require('./ai.routes');

function createV1Router(deps) {
  const router = express.Router();
  router.use('/health', createHealthRoutes(deps));
  router.use('/auth', createAuthRoutes(deps));
  router.use('/incidents', createIncidentsRoutes(deps));
  router.use('/teams', createTeamsRoutes(deps));
  router.use('/facilities', createFacilitiesRoutes(deps));
  router.use('/', createVerificationRoutes(deps));
  router.use('/', createFilesRoutes(deps));
  router.use('/alerts', createAlertsRoutes(deps));
  router.use('/', createAiRoutes(deps));
  return router;
}

module.exports = { createV1Router };
