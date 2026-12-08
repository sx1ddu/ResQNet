const { z } = require('zod');
const { cleanString } = require('./common.schemas');

const CreateAlertBody = z
  .object({
    message: cleanString(5, 500, { allowNewlines: true }),
    severity: z.enum(['info', 'warning', 'critical']).default('warning'),
    expiresInHours: z.number().int().min(1).max(168).default(24),
  })
  .strict();

module.exports = { CreateAlertBody };
