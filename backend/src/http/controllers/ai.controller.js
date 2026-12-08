const asyncHandler = require('express-async-handler');

function createAiController({ classificationService, assistantService }) {
  return {
    classify: asyncHandler(async (req, res) => {
      const result = await classificationService.preview(req.actor, req.valid.body);
      res.json({
        data: result,
        meta: { requestId: req.requestId },
      });
    }),

    assistantMessage: asyncHandler(async (req, res) => {
      const result = await assistantService.reply(req.actor, req.valid.body);
      res.json({
        data: result,
        meta: { requestId: req.requestId },
      });
    }),
  };
}

module.exports = { createAiController };
