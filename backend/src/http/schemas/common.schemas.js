/* eslint-disable no-control-regex */
const { z } = require('zod');

const CONTROL_CHARS_EXCEPT_NL = /[\x00-\x09\x0B-\x1F\x7F]/;

function cleanString(min, max, { allowNewlines = false } = {}) {
  let schema = z.string().trim().min(min).max(max);
  if (!allowNewlines) {
    schema = schema.refine((s) => !/[\x00-\x1F\x7F]/.test(s), {
      message: 'Control characters are not allowed',
    });
  } else {
    schema = schema.refine((s) => !CONTROL_CHARS_EXCEPT_NL.test(s), {
      message: 'Control characters are not allowed',
    });
  }
  return schema;
}

const objectId = z.string().regex(/^[0-9a-fA-F]{24}$/, 'Invalid ObjectId');
const revision = z.number().int().min(0);
const reason = cleanString(5, 500, { allowNewlines: true });
const uuidV4 = z
  .string()
  .regex(/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i, 'Must be a valid UUID v4');

const lng = z.number().finite().min(-180).max(180);
const lat = z.number().finite().min(-90).max(90);

const cursor = z.string().trim().min(1).max(200).optional();
const limit = z.coerce.number().int().min(1).max(100).default(25);

const idParam = z.object({ id: objectId }).strict();

module.exports = {
  cleanString,
  objectId,
  revision,
  reason,
  uuidV4,
  lng,
  lat,
  cursor,
  limit,
  idParam,
};
