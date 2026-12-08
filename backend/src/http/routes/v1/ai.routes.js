const express = require('express');
const { validate } = require('../../middleware/validate');
const { requirePermission } = require('../../middleware/requirePermission');
const { ClassifyDraftBody, AssistantMessageBody } = require('../../schemas/ai.schemas');

function createAiRoutes({ aiController, authenticate }) {
  const router = express.Router();
  router.use(authenticate);

  router.post('/ai/classify', requirePermission('ai.classify'), validate({ body: ClassifyDraftBody }), aiController.classify);
  router.post('/assistant/messages', requirePermission('assistant.use'), validate({ body: AssistantMessageBody }), aiController.assistantMessage);

  return router;
}

module.exports = { createAiRoutes };
