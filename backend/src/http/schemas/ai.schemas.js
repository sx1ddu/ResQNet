const { z } = require('zod');
const { cleanString, lng, lat } = require('./common.schemas');
const { INCIDENT_TYPES } = require('../../domain/incident/incident.constants');

const ClassifyDraftBody = z
  .object({
    title: cleanString(3, 160),
    description: cleanString(10, 5000, { allowNewlines: true }),
    type: z.enum(INCIDENT_TYPES).default('incident_report'),
  })
  .strict();

const AssistantMessageBody = z
  .object({
    message: cleanString(1, 500, { allowNewlines: true }),
    location: z.object({ lng, lat }).strict().optional(),
  })
  .strict();

const UploadBody = z
  .object({
    purpose: z.enum(['verification_document', 'incident_photo']),
  })
  .strict();

module.exports = { ClassifyDraftBody, AssistantMessageBody, UploadBody };
