const express = require('express');
const { z } = require('zod');
const { validate } = require('../../middleware/validate');
const { uploadMiddleware } = require('../../middleware/upload');
const { objectId } = require('../../schemas/common.schemas');
const { UploadBody } = require('../../schemas/ai.schemas');

const FileParams = z.object({ fileId: objectId }).strict();

function createFilesRoutes({ filesController, authenticate }) {
  const router = express.Router();
  // This router is mounted at '/', so authentication is attached per route. A router-level
  // `router.use(authenticate)` here would run for EVERY /api/v1 request that reaches this
  // router - including public endpoints mounted later (GET /alerts/active) and unknown routes,
  // which then answered 401 instead of 200/404.

  router.post('/uploads', authenticate, uploadMiddleware.single('file'), validate({ body: UploadBody }), filesController.upload);
  router.get('/files/:fileId', authenticate, validate({ params: FileParams }), filesController.getFile);

  return router;
}

module.exports = { createFilesRoutes };
