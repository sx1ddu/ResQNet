const asyncHandler = require('express-async-handler');

function createFilesController({ fileService }) {
  return {
    upload: asyncHandler(async (req, res) => {
      const result = await fileService.upload(req.actor, {
        file: req.file,
        purpose: req.valid.body.purpose,
      });
      res.status(201).json({
        data: result,
        meta: { requestId: req.requestId },
      });
    }),

    getFile: asyncHandler(async (req, res, next) => {
      const { info, stream } = await fileService.authorizeAndOpenStream(req.actor, req.valid.params.fileId);
      const disp = info.mimeType === 'application/pdf' ? 'attachment' : 'inline';
      res.setHeader('Content-Type', info.mimeType);
      res.setHeader('Content-Disposition', `${disp}; filename="${info.filename}"`);
      res.setHeader('X-Content-Type-Options', 'nosniff');
      res.setHeader('Cache-Control', 'private, no-store');
      res.setHeader('Content-Security-Policy', "default-src 'none'; img-src 'self'; style-src 'unsafe-inline'; sandbox");
      // A missing/corrupt GridFS chunk emits 'error' on the download stream. Without a handler that
      // would be an uncaught 'error' event and crash the process; instead end the response cleanly.
      stream.on('error', (err) => {
        if (!res.headersSent) {
          next(err);
        } else {
          res.destroy(err);
        }
      });
      stream.pipe(res);
    }),
  };
}

module.exports = { createFilesController };
