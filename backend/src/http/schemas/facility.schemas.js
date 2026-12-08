const { z } = require('zod');
const { cleanString, objectId, revision, lng, lat } = require('./common.schemas');

const FacilityListQuery = z
  .object({
    type: z.enum(['shelter', 'hospital']).optional(),
    status: z.enum(['operational', 'full', 'closed']).optional(),
  })
  .strict();

const FacilityCreateBody = z
  .object({
    type: z.enum(['shelter', 'hospital']),
    name: cleanString(2, 160),
    location: z
      .object({
        lng,
        lat,
        address: cleanString(0, 300).optional(),
      })
      .strict(),
    capacityTotal: z.number().int().min(1).max(100000),
    resources: z.array(cleanString(1, 60)).max(30).optional(),
    contactPhone: cleanString(0, 32).optional(),
    managedBy: objectId.optional(),
  })
  .strict();

const FacilityUpdateBody = z
  .object({
    name: cleanString(2, 160).optional(),
    address: cleanString(0, 300).optional(),
    contactPhone: cleanString(0, 32).optional(),
    resources: z.array(cleanString(1, 60)).max(30).optional(),
    capacityTotal: z.number().int().min(1).max(100000).optional(),
    location: z.object({ lng, lat, address: cleanString(0, 300).optional() }).strict().optional(),
    expectedRevision: revision,
  })
  .strict();

const OccupancyBody = z
  .object({
    capacityUsed: z.number().int().min(0).max(100000).optional(),
    delta: z.number().int().min(-100000).max(100000).refine((n) => n !== 0, 'delta cannot be 0').optional(),
    closed: z.boolean().optional(),
    expectedRevision: revision,
  })
  .strict()
  .superRefine((v, ctx) => {
    const count = [v.capacityUsed !== undefined, v.delta !== undefined, v.closed !== undefined].filter(Boolean).length;
    if (count !== 1) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ['capacityUsed'],
        message: 'Provide exactly one of capacityUsed, delta, or closed',
      });
    }
  });

module.exports = {
  FacilityListQuery,
  FacilityCreateBody,
  FacilityUpdateBody,
  OccupancyBody,
};
