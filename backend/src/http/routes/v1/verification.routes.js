const express = require('express');
const { validate } = require('../../middleware/validate');
const { requirePermission } = require('../../middleware/requirePermission');
const {
  SubmitVerificationBody,
  VerificationListQuery,
  VerificationParams,
  VerificationDecisionBody,
} = require('../../schemas/verification.schemas');

function createVerificationRoutes({ verificationController, authenticate }) {
  const router = express.Router();
  // This router is mounted at '/', so authentication is attached per route. A router-level
  // `router.use(authenticate)` here would run for EVERY /api/v1 request that reaches this
  // router - including public endpoints mounted later (GET /alerts/active) and unknown routes,
  // which then answered 401 instead of 200/404.

  router.post('/me/verification-document', authenticate, requirePermission('verification.submit'),
    validate({ body: SubmitVerificationBody }),
    verificationController.submit
  );

  router.get('/verification/submissions', authenticate, requirePermission('verification.review'),
    validate({ query: VerificationListQuery }),
    verificationController.list
  );

  router.get('/verification/submissions/:userId', authenticate, requirePermission('verification.review'),
    validate({ params: VerificationParams }),
    verificationController.get
  );

  router.get('/verification/submissions/:userId/document', authenticate, requirePermission('verification.review'),
    validate({ params: VerificationParams }),
    verificationController.getDocument
  );

  router.post('/verification/submissions/:userId/decision', authenticate, requirePermission('verification.review'),
    validate({ params: VerificationParams, body: VerificationDecisionBody }),
    verificationController.decide
  );

  return router;
}

module.exports = { createVerificationRoutes };
