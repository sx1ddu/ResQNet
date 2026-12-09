import { describe, it, expect, beforeAll } from 'vitest';
import request from 'supertest';
const jwt = require('jsonwebtoken');
const { createTestApp } = require('../helpers/app');

// These HTTP-level tests exercise the real Express app WITHOUT a database connection.
// Everything checked here happens before (or instead of) a database call, so they run even
// where MongoDB is unavailable, and also prove the "database down" behaviour (503, not 401/500).
describe('HTTP pipeline without a database (security headers, validation, errors)', () => {
  let ctx;
  beforeAll(() => {
    ctx = createTestApp();
  });

  it('liveness is 200, readiness is 503 with a db=down check', async () => {
    const live = await request(ctx.app).get('/api/v1/health/live');
    expect(live.status).toBe(200);
    expect(live.headers['x-request-id']).toMatch(/^req_/);
    const ready = await request(ctx.app).get('/api/v1/health/ready');
    expect(ready.status).toBe(503);
    expect(ready.body.error.code).toBe('SERVICE_NOT_READY');
    expect(ready.body.error.details.checks.db).toBe('down');
  });

  it('sets helmet security headers and hides X-Powered-By', async () => {
    const res = await request(ctx.app).get('/api/v1/health/live');
    expect(res.headers['x-powered-by']).toBeUndefined();
    expect(res.headers['x-content-type-options']).toBe('nosniff');
    expect(res.headers['content-security-policy']).toBeDefined();
  });

  it('CORS: allow-listed origin is reflected with credentials, others are not', async () => {
    const ok = await request(ctx.app).options('/api/v1/auth/login').set('Origin', 'http://localhost:5173').set('Access-Control-Request-Method', 'POST');
    expect(ok.headers['access-control-allow-origin']).toBe('http://localhost:5173');
    expect(ok.headers['access-control-allow-credentials']).toBe('true');
    const bad = await request(ctx.app).options('/api/v1/auth/login').set('Origin', 'https://evil.example').set('Access-Control-Request-Method', 'POST');
    expect(bad.headers['access-control-allow-origin']).toBeUndefined();
  });

  it('malformed JSON -> 400 INVALID_JSON (not 500)', async () => {
    const res = await request(ctx.app).post('/api/v1/auth/login').set('Content-Type', 'application/json').send('{"email": "a@b.c",');
    expect(res.status).toBe(400);
    expect(res.body.error.code).toBe('INVALID_JSON');
    expect(JSON.stringify(res.body)).not.toMatch(/stack|at Object\./);
  });

  it('oversized JSON body -> 413', async () => {
    const res = await request(ctx.app).post('/api/v1/auth/login').set('Content-Type', 'application/json').send(JSON.stringify({ email: 'a@b.co', password: 'x'.repeat(40000) }));
    expect(res.status).toBe(413);
    expect(res.body.error.code).toBe('PAYLOAD_TOO_LARGE');
  });

  it('unknown route and wrong method -> 404 ROUTE_NOT_FOUND with error envelope', async () => {
    const res = await request(ctx.app).patch('/api/v1/no-such-route');
    expect(res.status).toBe(404);
    expect(res.body.error.code).toBe('ROUTE_NOT_FOUND');
    expect(res.body.error.requestId).toMatch(/^req_/);
  });

  it('missing / malformed / wrong-algorithm / expired tokens -> 401 with distinct codes', async () => {
    const none = await request(ctx.app).get('/api/v1/incidents');
    expect(none.status).toBe(401);
    expect(none.body.error.code).toBe('AUTHENTICATION_REQUIRED');
    const garbage = await request(ctx.app).get('/api/v1/incidents').set('Authorization', 'Bearer not.a.jwt');
    expect(garbage.body.error.code).toBe('TOKEN_INVALID');
    const unsigned = jwt.sign({ sub: '650000000000000000000001', sid: 'x' }, '', { algorithm: 'none', issuer: 'resqnet', audience: 'resqnet-api' });
    const algNone = await request(ctx.app).get('/api/v1/incidents').set('Authorization', `Bearer ${unsigned}`);
    expect(algNone.status).toBe(401);
    const forged = jwt.sign({ sub: '650000000000000000000001', sid: 'x' }, 'some-other-secret-that-is-long-enough!!', { issuer: 'resqnet', audience: 'resqnet-api' });
    const wrongKey = await request(ctx.app).get('/api/v1/incidents').set('Authorization', `Bearer ${forged}`);
    expect(wrongKey.body.error.code).toBe('TOKEN_INVALID');
    const expired = jwt.sign({ sub: '650000000000000000000001', sid: 'x', exp: Math.floor(Date.now() / 1000) - 60 }, ctx.config.JWT_ACCESS_SECRET, { issuer: 'resqnet', audience: 'resqnet-api' });
    const exp = await request(ctx.app).get('/api/v1/incidents').set('Authorization', `Bearer ${expired}`);
    expect(exp.body.error.code).toBe('TOKEN_EXPIRED');
  });

  it('valid token while the database is down -> 503 DATABASE_UNAVAILABLE (never 401, F-11)', async () => {
    const token = jwt.sign({ sub: '650000000000000000000001', sid: 'abcdefgh', role: 'citizen' }, ctx.config.JWT_ACCESS_SECRET, { issuer: 'resqnet', audience: 'resqnet-api', expiresIn: '5m' });
    const res = await request(ctx.app).get('/api/v1/incidents').set('Authorization', `Bearer ${token}`);
    expect(res.status).toBe(503);
    expect(res.body.error.code).toBe('DATABASE_UNAVAILABLE');
    expect(res.headers['retry-after']).toBe('5');
  });

  it('public alerts while the database is down -> 503 (an error, never an empty all-clear list)', async () => {
    const res = await request(ctx.app).get('/api/v1/alerts/active');
    expect(res.status).toBe(503);
    expect(res.body.data).toBeUndefined();
  });

  it('query operator injection and parameter pollution are rejected by validation', async () => {
    const res = await request(ctx.app).get('/api/v1/facilities/public?status[$ne]=closed');
    expect(res.status).toBe(400);
    expect(res.body.error.code).toBe('VALIDATION_FAILED');
    const polluted = await request(ctx.app).get('/api/v1/facilities/public?type=shelter&type=hospital');
    expect(polluted.status).toBe(400);
  });

  it('login body with an operator object instead of a string is rejected (NoSQL injection)', async () => {
    const res = await request(ctx.app).post('/api/v1/auth/login').send({ email: { $ne: null }, password: 'x' });
    expect(res.status).toBe(400);
    expect(res.body.error.code).toBe('VALIDATION_FAILED');
  });

  it('refresh/logout require an allow-listed Origin header (CSRF defence for cookie endpoints)', async () => {
    const noOrigin = await request(ctx.app).post('/api/v1/auth/refresh');
    expect(noOrigin.status).toBe(403);
    expect(noOrigin.body.error.code).toBe('ORIGIN_NOT_ALLOWED');
    const evil = await request(ctx.app).post('/api/v1/auth/logout').set('Origin', 'https://evil.example');
    expect(evil.status).toBe(403);
  });

  it('refresh with a malformed cookie -> 401 REFRESH_INVALID', async () => {
    const res = await request(ctx.app).post('/api/v1/auth/refresh').set('Origin', 'http://localhost:5173').set('Cookie', 'rq_rt=garbage');
    expect(res.status).toBe(401);
    expect(res.body.error.code).toBe('REFRESH_INVALID');
  });

  it('legacy /api routes use the legacy envelope and are rate limited like /api/v1', async () => {
    const res = await request(ctx.app).get('/api/health');
    expect(res.status).toBe(200);
    expect(res.headers['ratelimit-policy'] || res.headers['ratelimit']).toBeDefined();
    const missing = await request(ctx.app).get('/api/does-not-exist');
    expect(missing.body.success).toBe(false);
  });

  it('weak / short passwords are rejected at registration before any database write', async () => {
    const res = await request(ctx.app).post('/api/v1/auth/register').send({ name: 'Test', email: 'weak@example.com', password: 'short' });
    expect(res.status).toBe(400);
  });
});

describe('QA-16 routers mounted at "/" do not force authentication on other routes', () => {
  it('anonymous GET /alerts/active reaches the alerts controller (503 here only because no DB), not 401', async () => {
    const ctx2 = createTestApp();
    const res = await request(ctx2.app).get('/api/v1/alerts/active');
    expect(res.status).not.toBe(401);
  });
  it('anonymous request to an unknown /api/v1 path is 404, protected routes still 401', async () => {
    const ctx2 = createTestApp();
    expect((await request(ctx2.app).get('/api/v1/unknown-thing')).status).toBe(404);
    expect((await request(ctx2.app).post('/api/v1/ai/classify').send({})).status).toBe(401);
    expect((await request(ctx2.app).get('/api/v1/verification/submissions')).status).toBe(401);
    expect((await request(ctx2.app).post('/api/v1/uploads')).status).toBe(401);
  });
});
