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
  router.use(authenticate);

  router.post(
    '/me/verification-document',
    requirePermission('verification.submit'),
    validate({ body: SubmitVerificationBody }),
    verificationController.submit
  );

  router.get(
    '/verification/submissions',
    requirePermission('verification.review'),
    validate({ query: VerificationListQuery }),
    verificationController.list
  );

  router.get(
    '/verification/submissions/:userId',
    requirePermission('verification.review'),
    validate({ params: VerificationParams }),
    verificationController.get
  );

  router.get(
    '/verification/submissions/:userId/document',
    requirePermission('verification.review'),
    validate({ params: VerificationParams }),
    verificationController.getDocument
  );

  router.post(
    '/verification/submissions/:userId/decision',
    requirePermission('verification.review'),
    validate({ params: VerificationParams, body: VerificationDecisionBody }),
    verificationController.decide
  );

  return router;
}

module.exports = { createVerificationRoutes };
