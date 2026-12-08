const { z } = require('zod');
const { cleanString } = require('./common.schemas');
const { PUBLIC_REGISTRATION } = require('../../domain/identity/roles');

const RegisterBody = z
  .object({
    name: cleanString(2, 100),
    email: z.string().trim().toLowerCase().email().max(254),
    password: z.string().min(1).max(200),
    role: z.enum(PUBLIC_REGISTRATION).default('citizen'),
    organizationName: cleanString(2, 160).optional(),
    phone: cleanString(5, 32).optional(),
  })
  .strict();

const LoginBody = z
  .object({
    email: z.string().trim().toLowerCase().email().max(254),
    password: z.string().min(1).max(200),
  })
  .strict();

const RevokeSessionParams = z
  .object({
    sid: z.string().trim().min(8).max(64),
  })
  .strict();

module.exports = { RegisterBody, LoginBody, RevokeSessionParams };
