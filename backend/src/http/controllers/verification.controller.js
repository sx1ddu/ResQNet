const asyncHandler = require('express-async-handler');
const { presentUser } = require('../presenters/userPresenter');
const { NotFoundError } = require('../../shared/errors');

function createVerificationController({ verificationService, fileService, publisher }) {
  return {
    submit: asyncHandler(async (req, res) => {
      const { result, events } = await verificationService.submit(req.actor, req.valid.body);
      publisher?.publish(events);
      res.json({
        data: presentUser('me', result),
        meta: { requestId: req.requestId },
      });
    }),

    list: asyncHandler(async (req, res) => {
      const list = await verificationService.list(req.actor, req.valid.query);
      res.json({
        data: list.map((u) => presentUser('submission', u)),
        meta: { requestId: req.requestId },
      });
    }),

    get: asyncHandler(async (req, res) => {
      const user = await verificationService.get(req.actor, req.valid.params.userId);
      res.json({
        data: presentUser('submission', user),
        meta: { requestId: req.requestId },
      });
    }),

    getDocument: asyncHandler(async (req, res) => {
      const user = await verificationService.get(req.actor, req.valid.params.userId);
      const fileId = user.verification?.document?.fileId;
      if (!fileId) {
        throw new NotFoundError('FILE_NOT_FOUND', 'Verification document not found');
      }
      const { info, stream } = await fileService.authorizeAndOpenStream(req.actor, fileId);
      const disp = info.mimeType === 'application/pdf' ? 'attachment' : 'inline';
      res.setHeader('Content-Type', info.mimeType);
      res.setHeader('Content-Disposition', `${disp}; filename="${info.filename}"`);
      res.setHeader('X-Content-Type-Options', 'nosniff');
      res.setHeader('Cache-Control', 'private, no-store');
      res.setHeader('Content-Security-Policy', "default-src 'none'; img-src 'self'; style-src 'unsafe-inline'; sandbox");
      stream.pipe(res);
    }),

    decide: asyncHandler(async (req, res) => {
      const { result, events } = await verificationService.decide(req.actor, req.valid.params.userId, req.valid.body);
      publisher?.publish(events);
      res.json({
        data: presentUser('submission', result),
        meta: { requestId: req.requestId },
      });
    }),
  };
}

module.exports = { createVerificationController };
