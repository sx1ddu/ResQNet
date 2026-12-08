const express = require('express');

function createHealthRoutes({ healthController }) {
  const router = express.Router();
  router.get('/live', healthController.getLive);
  router.get('/ready', healthController.getReady);
  return router;
}

module.exports = { createHealthRoutes };
