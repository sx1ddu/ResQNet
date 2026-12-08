const { z } = require('zod');
const {
  cleanString,
  objectId,
  revision,
  reason,
  uuidV4,
  lng,
  lat,
  cursor,
  limit,
} = require('./common.schemas');
const {
  CATEGORIES,
  LEVELS,
  STATUSES,
  INCIDENT_TYPES,
  RESOLUTION_CODES,
} = require('../../domain/incident/incident.constants');

function makeIncidentCreateBody(config = {}) {
  return z
    .object({
      type: z.enum(INCIDENT_TYPES).default('incident_report'),
      title: cleanString(3, 160),
      description: cleanString(10, 5000, { allowNewlines: true }),
      category: z.enum(CATEGORIES).optional(),
      reportedSeverity: z.enum(LEVELS).optional(),
      location: z
        .object({
          lng,
          lat,
          address: cleanString(0, 300).optional(),
          source: z.enum(['gps', 'pin', 'address', 'demo']),
          accuracyMeters: z.number().finite().min(0).max(100000).optional(),
        })
        .strict(),
      reporterLocation: z
        .object({
          lng,
          lat,
          accuracyMeters: z.number().finite().min(0).max(100000).optional(),
          capturedAt: z.string().datetime().optional(),
        })
        .strict()
        .optional(),
      attachmentIds: z.array(objectId).max(3).optional(),
    })
    .strict()
    .superRefine((v, ctx) => {
      if (v.location.source === 'demo' && !config.DEMO_MODE) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          path: ['location', 'source'],
          message: 'Demo location source is disabled',
        });
      }
    });
}

const IncidentCreateHeaders = z
  .object({
    'idempotency-key': uuidV4,
  })
  .passthrough();

const IncidentListQuery = z
  .object({
    scope: z.enum(['mine', 'nearby', 'assigned', 'claimable', 'handover', 'all']).default('mine'),
    status: z.enum(STATUSES).optional(),
    severity: z.enum(LEVELS).optional(),
    category: z.enum(CATEGORIES).optional(),
    type: z.enum(INCIDENT_TYPES).optional(),
    escalated: z
      .enum(['true', 'false'])
      .transform((v) => v === 'true')
      .optional(),
    bbox: z
      .string()
      .regex(/^-?\d+(\.\d+)?,-?\d+(\.\d+)?,-?\d+(\.\d+)?,-?\d+(\.\d+)?$/)
      .transform((s) => s.split(',').map(Number))
      .refine(([minLng, minLat, maxLng, maxLat]) => {
        return (
          minLng >= -180 &&
          maxLng <= 180 &&
          minLat >= -90 &&
          maxLat <= 90 &&
          maxLng > minLng &&
          maxLat > minLat &&
          maxLng - minLng <= 0.5 &&
          maxLat - minLat <= 0.5
        );
      }, 'bbox must be valid and span at most 0.5 degrees')
      .optional(),
    cursor,
    limit,
  })
  .strict();

const TransitionBody = z
  .object({
    to: z.enum(STATUSES),
    reason: reason.optional(),
    expectedRevision: revision,
    resolution: z
      .object({
        code: z.enum(RESOLUTION_CODES),
        note: cleanString(0, 500, { allowNewlines: true }).optional(),
      })
      .strict()
      .optional(),
  })
  .strict()
  .superRefine((v, ctx) => {
    if (v.to === 'resolved' && !v.resolution) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ['resolution'],
        message: 'resolution is required when transitioning to resolved',
      });
    }
    if (v.resolution && ['other', 'false_alarm'].includes(v.resolution.code) && (!v.resolution.note || v.resolution.note.trim().length < 5)) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ['resolution', 'note'],
        message: 'resolution.note (>= 5 chars) is required for other or false_alarm',
      });
    }
  });

const ClaimBody = z
  .object({
    expectedRevision: revision.optional(),
  })
  .strict();

const AssignBody = z
  .object({
    teamId: objectId,
    reason: reason.optional(),
    expectedRevision: revision,
  })
  .strict();

const UnassignBody = z
  .object({
    reason,
    expectedRevision: revision,
  })
  .strict();

const VoteBody = z
  .object({
    vote: z.enum(['confirm', 'dispute']),
    location: z.object({ lng, lat }).strict().optional(),
  })
  .strict();

const AuthorityDecisionBody = z
  .object({
    decision: z.enum(['confirmed', 'rejected']),
    note: cleanString(0, 500, { allowNewlines: true }).optional(),
    expectedRevision: revision,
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

const OverrideSeverityBody = z
  .object({
    severity: z.enum(LEVELS),
    reason,
    expectedRevision: revision,
  })
  .strict();

const OverrideCategoryBody = z
  .object({
    category: z.enum(CATEGORIES),
    reason,
    expectedRevision: revision,
  })
  .strict();

const DismissDuplicateBody = z
  .object({
    reason,
    expectedRevision: revision.optional(),
  })
  .strict();

const MergeBody = z
  .object({
    targetId: objectId,
    reason,
    expectedRevision: revision,
  })
  .strict();

const UnmergeBody = z
  .object({
    reason,
    expectedRevision: revision,
  })
  .strict();

module.exports = {
  makeIncidentCreateBody,
  IncidentCreateHeaders,
  IncidentListQuery,
  TransitionBody,
  ClaimBody,
  AssignBody,
  UnassignBody,
  VoteBody,
  AuthorityDecisionBody,
  OverrideSeverityBody,
  OverrideCategoryBody,
  DismissDuplicateBody,
  MergeBody,
  UnmergeBody,
};
