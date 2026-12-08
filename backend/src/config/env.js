const { z } = require('zod');

const boolFlag = (defaultVal = false) =>
  z
    .union([z.boolean(), z.enum(['true', 'false', '1', '0', ''])])
    .optional()
    .transform((v) => {
      if (v === undefined || v === '') return defaultVal;
      if (typeof v === 'boolean') return v;
      return v === 'true' || v === '1';
    });

function parseTrustProxy(val) {
  if (val === undefined || val === '' || val === 'false' || val === false) return false;
  if (val === 'true' || val === true) return true;
  if (/^\d+$/.test(String(val))) return Number(val);
  return String(val);
}

const envSchema = z
  .object({
    NODE_ENV: z.enum(['development', 'test', 'production']).default('development'),
    PORT: z.coerce.number().int().min(1).max(65535).default(5000),
    MONGO_URI: z.string().trim().optional().default(''),
    CLIENT_URL: z.string().trim().optional().default(''),
    CORS_ORIGINS: z.string().trim().optional().default(''),
    JWT_ACCESS_SECRET: z.string().optional().default(''),
    JWT_ACCESS_EXPIRES: z.string().trim().default('15m'),
    JWT_REFRESH_SECRET: z.string().optional().default(''),
    IP_HASH_SALT: z.string().optional().default(''),
    TRUST_PROXY: z.union([z.string(), z.boolean(), z.number()]).optional().default('false'),
    COOKIE_SECURE: boolFlag(false),
    CROSS_SITE_COOKIES: boolFlag(false),
    DEMO_MODE: boolFlag(false),
    AI_PROVIDER: z.enum(['rules', 'gemini']).default('rules'),
    GEMINI_API_KEY: z.string().trim().optional().default(''),
    GEMINI_MODEL: z.string().trim().optional().default(''),
    AI_TIMEOUT_MS: z.coerce.number().int().min(500).max(30000).default(4000),
    AI_MAX_CONCURRENCY: z.coerce.number().int().min(1).max(20).default(2),
    AI_DAILY_LIMIT: z.coerce.number().int().min(0).max(100000).default(500),
    RESCUE_SELF_CLAIM: boolFlag(true),
    MAX_ACTIVE_ASSIGNMENTS: z.coerce.number().int().min(1).max(20).default(3),
    DUPLICATE_WINDOW_HOURS: z.coerce.number().int().min(1).max(72).default(6),
    REALTIME_PUBLIC_ALERTS: boolFlag(true),
    STORAGE_MAX_BYTES: z.coerce.number().int().min(1024).default(300 * 1024 * 1024),
    LOG_LEVEL: z.enum(['fatal', 'error', 'warn', 'info', 'debug', 'trace', 'silent']).default('info'),
    EXPOSE_ERROR_DEBUG: boolFlag(false),
  })
  .superRefine((data, ctx) => {
    const isProd = data.NODE_ENV === 'production';

    if (isProd) {
      if (!data.MONGO_URI) {
        ctx.addIssue({ code: z.ZodIssueCode.custom, path: ['MONGO_URI'], message: 'MONGO_URI is required in production' });
      }
      if (!data.CORS_ORIGINS && !data.CLIENT_URL) {
        ctx.addIssue({ code: z.ZodIssueCode.custom, path: ['CORS_ORIGINS'], message: 'CORS_ORIGINS is required in production (no wildcard fallback)' });
      }
      if (Buffer.byteLength(data.JWT_ACCESS_SECRET || '', 'utf8') < 32) {
        ctx.addIssue({ code: z.ZodIssueCode.custom, path: ['JWT_ACCESS_SECRET'], message: 'JWT_ACCESS_SECRET must be at least 32 bytes in production' });
      }
      if (!data.IP_HASH_SALT || data.IP_HASH_SALT.length < 16) {
        ctx.addIssue({ code: z.ZodIssueCode.custom, path: ['IP_HASH_SALT'], message: 'IP_HASH_SALT (>= 16 chars) is required in production' });
      }
    }

    if (data.AI_PROVIDER === 'gemini') {
      if (!data.GEMINI_API_KEY) {
        ctx.addIssue({ code: z.ZodIssueCode.custom, path: ['GEMINI_API_KEY'], message: 'GEMINI_API_KEY is required when AI_PROVIDER=gemini' });
      }
      if (!data.GEMINI_MODEL) {
        ctx.addIssue({ code: z.ZodIssueCode.custom, path: ['GEMINI_MODEL'], message: 'GEMINI_MODEL is required when AI_PROVIDER=gemini' });
      }
    }

    const rawOrigins = data.CORS_ORIGINS || data.CLIENT_URL || '';
    if (rawOrigins.split(',').some((o) => o.trim() === '*')) {
      ctx.addIssue({ code: z.ZodIssueCode.custom, path: ['CORS_ORIGINS'], message: 'Wildcard "*" is forbidden in CORS_ORIGINS' });
    }
  });

function loadEnv(rawEnv = process.env, { warn = console.warn } = {}) {
  const parsed = envSchema.safeParse(rawEnv);
  if (!parsed.success) {
    const details = parsed.error.issues.map((i) => `${i.path.join('.') || 'env'}: ${i.message}`);
    const err = new Error(`Invalid configuration:\n- ${details.join('\n- ')}`);
    err.issues = details;
    throw err;
  }

  const d = parsed.data;
  if (!d.CORS_ORIGINS && d.CLIENT_URL) {
    warn('[config] CLIENT_URL is deprecated; use CORS_ORIGINS instead.');
  }
  if (d.JWT_REFRESH_SECRET) {
    warn('[config] JWT_REFRESH_SECRET is deprecated and ignored (opaque session tokens are used).');
  }

  const rawCors = d.CORS_ORIGINS || d.CLIENT_URL || (d.NODE_ENV !== 'production' ? 'http://localhost:5173' : '');
  const corsOrigins = rawCors
    .split(',')
    .map((s) => s.trim())
    .filter(Boolean);

  const jwtSecret =
    d.JWT_ACCESS_SECRET ||
    (d.NODE_ENV === 'test'
      ? 'resqnet-test-jwt-secret-at-least-32-bytes-long!'
      : 'resqnet-dev-jwt-secret-at-least-32-bytes-long!');

  const ipHashSalt = d.IP_HASH_SALT || 'resqnet-dev-ip-hash-salt';

  const config = {
    ...d,
    CORS_ORIGINS: corsOrigins,
    JWT_ACCESS_SECRET: jwtSecret,
    IP_HASH_SALT: ipHashSalt,
    TRUST_PROXY: parseTrustProxy(d.TRUST_PROXY),
    COOKIE_SECURE: d.NODE_ENV === 'production' ? true : d.COOKIE_SECURE,
  };

  Object.freeze(config.CORS_ORIGINS);
  return Object.freeze(config);
}

let cachedConfig = null;
function getConfig() {
  if (!cachedConfig) {
    cachedConfig = loadEnv(process.env);
  }
  return cachedConfig;
}

function resetConfigForTest() {
  cachedConfig = null;
}

module.exports = { loadEnv, getConfig, resetConfigForTest };
