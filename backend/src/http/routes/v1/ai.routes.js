const express = require('express');
const { validate } = require('../../middleware/validate');
const { requirePermission } = require('../../middleware/requirePermission');
const { ClassifyDraftBody, AssistantMessageBody } = require('../../schemas/ai.schemas');

function createAiRoutes({ aiController, authenticate }) {
  const router = express.Router();
  // This router is mounted at '/', so authentication is attached per route. A router-level
  // `router.use(authenticate)` here would run for EVERY /api/v1 request that reaches this
  // router - including public endpoints mounted later (GET /alerts/active) and unknown routes,
  // which then answered 401 instead of 200/404.

  router.post('/ai/classify', authenticate, requirePermission('ai.classify'), validate({ body: ClassifyDraftBody }), aiController.classify);
  router.post('/assistant/messages', authenticate, requirePermission('assistant.use'), validate({ body: AssistantMessageBody }), aiController.assistantMessage);

  return router;
}

module.exports = { createAiRoutes };
