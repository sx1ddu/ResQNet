const { z } = require('zod');
const { cleanString, objectId } = require('./common.schemas');
const { ORG_ROLES } = require('../../domain/identity/roles');

const SubmitVerificationBody = z
  .object({
    fileId: objectId,
  })
  .strict();

const VerificationListQuery = z
  .object({
    status: z.enum(['not_submitted', 'pending', 'approved', 'rejected']).default('pending'),
    role: z.enum(ORG_ROLES).optional(),
  })
  .strict();

const VerificationParams = z
  .object({
    userId: objectId,
  })
  .strict();

const VerificationDecisionBody = z
  .object({
    decision: z.enum(['approved', 'rejected']),
    note: cleanString(0, 500, { allowNewlines: true }).optional(),
  })
  .strict()
  .superRefine((v, ctx) => {
    if (v.decision === 'rejected' && (!v.note || v.note.trim().length < 5)) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ['note'],
        message: 'Rejection note (>= 5 chars) is required',
      });
    }
  });

module.exports = {
  SubmitVerificationBody,
  VerificationListQuery,
  VerificationParams,
  VerificationDecisionBody,
};
