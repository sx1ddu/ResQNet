const multer = require('multer');

const uploadMiddleware = multer({
  storage: multer.memoryStorage(),
  limits: {
    fileSize: 5 * 1024 * 1024,
    files: 1,
    fields: 2,
  },
});

module.exports = { uploadMiddleware };
