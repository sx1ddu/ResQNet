const express = require('express');
const { z } = require('zod');
const { validate } = require('../../middleware/validate');
const { requirePermission } = require('../../middleware/requirePermission');
const { idParam, uuidV4 } = require('../../schemas/common.schemas');
const { CreateAlertBody } = require('../../schemas/alert.schemas');

const OptionalIdempotencyHeaders = z
  .object({
    'idempotency-key': uuidV4.optional(),
  })
  .passthrough();

function createAlertsRoutes({ alertsController, authenticate }) {
  const router = express.Router();

  router.get('/active', alertsController.listActive);

  router.use(authenticate);
  router.post(
    '/',
    requirePermission('alert.create'),
    validate({ headers: OptionalIdempotencyHeaders, body: CreateAlertBody }),
    alertsController.create
  );
  router.post('/:id/dismiss', requirePermission('alert.dismiss'), validate({ params: idParam }), alertsController.dismiss);

  return router;
}

module.exports = { createAlertsRoutes };
