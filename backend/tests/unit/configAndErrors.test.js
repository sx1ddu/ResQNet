import { describe, it, expect } from 'vitest';
const { loadEnv } = require('../../src/config/env');
const { normaliseError } = require('../../src/http/middleware/errorHandler');
const { checkPassword } = require('../../src/domain/identity/passwordPolicy');
const { DomainError, ValidationError } = require('../../src/shared/errors');

describe('Config, Error Normalisation, Password Policy (UT-CFG-*, UT-ERR-*, UT-AUTH-*)', () => {
  it('UT-CFG-01: production fails without CORS_ORIGINS, strong JWT secret, or IP_HASH_SALT', () => {
    expect(() => loadEnv({ NODE_ENV: 'production', MONGO_URI: 'mongodb://localhost/x' })).toThrow(/CORS_ORIGINS/);
    expect(() =>
      loadEnv({
        NODE_ENV: 'production',
        MONGO_URI: 'mongodb://localhost/x',
        CORS_ORIGINS: '*',
        JWT_ACCESS_SECRET: 'short',
      })
    ).toThrow(/Wildcard|32 bytes/);
    expect(() =>
      loadEnv({
        NODE_ENV: 'test',
        AI_PROVIDER: 'gemini',
      })
    ).toThrow(/GEMINI_MODEL/);
  });

  it('UT-CFG-02: valid production config succeeds and freezes', () => {
    const cfg = loadEnv({
      NODE_ENV: 'production',
      MONGO_URI: 'mongodb+srv://x',
      CORS_ORIGINS: 'https://resqnet.vercel.app',
      JWT_ACCESS_SECRET: 'a'.repeat(40),
      IP_HASH_SALT: 'b'.repeat(20),
    });
    expect(Object.isFrozen(cfg)).toBe(true);
    expect(cfg.COOKIE_SECURE).toBe(true);
    expect(cfg.CORS_ORIGINS).toEqual(['https://resqnet.vercel.app']);
  });

  it('UT-ERR-01..05: normalises malformed JSON, CastError, Mongo network errors, and DomainErrors', () => {
    const jsonErr = normaliseError({ type: 'entity.parse.failed' });
    expect(jsonErr).toBeInstanceOf(ValidationError);
    expect(jsonErr.code).toBe('INVALID_JSON');

    const castErr = normaliseError({ name: 'CastError' });
    expect(castErr.status).toBe(404);

    const dbErr = normaliseError({ name: 'MongoServerSelectionError', message: 'connect ECONNREFUSED' });
    expect(dbErr.status).toBe(503);
    expect(dbErr.code).toBe('DATABASE_UNAVAILABLE');
    expect(dbErr.expose).toBe(false);

    const domErr = normaliseError(new DomainError('ILLEGAL_TRANSITION', 'bad move', { kind: 'conflict' }));
    expect(domErr.status).toBe(409);
  });

  it('UT-AUTH-01: password policy enforces 10-72 bytes, common passwords, and no email/name', () => {
    const common = new Set(['password1234', 'qwerty12345']);
    expect(checkPassword('short', {}, common).valid).toBe(false);
    expect(checkPassword('a'.repeat(73), {}, common).valid).toBe(false);
    expect(checkPassword('password1234', {}, common).valid).toBe(false);
    expect(checkPassword('aarav-secret-99', { email: 'aarav@test.com', name: 'Aarav' }, common).valid).toBe(false);
    expect(checkPassword('Correct!Horse#2026', { email: 'aarav@test.com', name: 'Aarav' }, common).valid).toBe(true);
  });
});
