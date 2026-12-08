const express = require('express');
const { z } = require('zod');
const { validate } = require('../../middleware/validate');
const { uploadMiddleware } = require('../../middleware/upload');
const { objectId } = require('../../schemas/common.schemas');
const { UploadBody } = require('../../schemas/ai.schemas');

const FileParams = z.object({ fileId: objectId }).strict();

function createFilesRoutes({ filesController, authenticate }) {
  const router = express.Router();
  router.use(authenticate);

  router.post('/uploads', uploadMiddleware.single('file'), validate({ body: UploadBody }), filesController.upload);
  router.get('/files/:fileId', validate({ params: FileParams }), filesController.getFile);

  return router;
}

module.exports = { createFilesRoutes };
