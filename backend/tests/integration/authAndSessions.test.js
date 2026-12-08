import { describe, it, expect, beforeAll, afterAll, beforeEach } from 'vitest';
const request = require('supertest');
const jwt = require('jsonwebtoken');
const mongoose = require('mongoose');
const { startTestDb, stopTestDb, clearTestDb, syncAllIndexes } = require('../helpers/db');
const { createTestApp } = require('../helpers/app');
const { createAndLoginUser } = require('../helpers/auth');

describe('Auth, Sessions, Error Separation & Security (IT-AUTH-*, IT-SES-*, SEC-AUTH-*, IT-ERR-*)', () => {
  let ctx;

  beforeAll(async () => {
    await startTestDb();
    ctx = createTestApp();
    await syncAllIndexes();
  });

  afterAll(async () => {
    await stopTestDb();
  });

  beforeEach(async () => {
    await clearTestDb();
  });

  it('IT-AUTH-01 & SEC-AUTH-01: registration allows only PUBLIC_REGISTRATION roles and enforces strong passwords', async () => {
    const weak = await request(ctx.app).post('/api/v1/auth/register').send({
      name: 'Alice',
      email: 'alice@example.com',
      password: 'password1234',
      role: 'citizen',
    });
    expect(weak.status).toBe(400);

    const forbiddenRole = await request(ctx.app).post('/api/v1/auth/register').send({
      name: 'Alice',
      email: 'alice@example.com',
      password: 'Strong!Password#2026',
      role: 'eoc',
    });
    expect(forbiddenRole.status).toBe(400);

    const hiddenRole = await request(ctx.app).post('/api/v1/auth/register').send({
      name: 'Alice',
      email: 'alice@example.com',
      password: 'Strong!Password#2026',
      role: 'volunteer',
    });
    expect(hiddenRole.status).toBe(400);

    const ok = await request(ctx.app).post('/api/v1/auth/register').send({
      name: 'Alice',
      email: 'alice@example.com',
      password: 'Strong!Password#2026',
      role: 'citizen',
    });
    expect(ok.status).toBe(201);
    expect(ok.body.data.accessToken).toBeTruthy();
    expect(ok.body.data.user.password).toBeUndefined();
    expect(ok.headers['set-cookie']?.[0]).toContain('rq_rt=');
  });

  it('IT-SES-01..05: refresh rotates token, enforces Origin check, and detects reuse outside grace window', async () => {
    const reg = await request(ctx.app)
      .post('/api/v1/auth/register')
      .send({
        name: 'Bob',
        email: 'bob@example.com',
        password: 'Strong!Password#2026',
        role: 'citizen',
      });
    const cookie1 = reg.headers['set-cookie'][0];

    // Missing Origin -> 403 ORIGIN_NOT_ALLOWED
    const noOrigin = await request(ctx.app).post('/api/v1/auth/refresh').set('Cookie', cookie1);
    expect(noOrigin.status).toBe(403);
    expect(noOrigin.body.error.code).toBe('ORIGIN_NOT_ALLOWED');

    // Valid refresh -> rotates cookie
    const ref1 = await request(ctx.app)
      .post('/api/v1/auth/refresh')
      .set('Origin', 'http://localhost:5173')
      .set('Cookie', cookie1);
    expect(ref1.status).toBe(200);
    const cookie2 = ref1.headers['set-cookie'][0];
    expect(cookie2).not.toBe(cookie1);

    // Within 20s grace window -> 409 REFRESH_RACE (does not revoke session)
    const grace = await request(ctx.app)
      .post('/api/v1/auth/refresh')
      .set('Origin', 'http://localhost:5173')
      .set('Cookie', cookie1);
    expect(grace.status).toBe(409);
    expect(grace.body.error.code).toBe('REFRESH_RACE');

    // Simulate rotatedAt > 25s ago -> reuse detected -> 401 SESSION_REVOKED
    const sid = cookie1.split('=')[1].split('.')[0];
    await ctx.models.Session.updateOne({ _id: sid }, { $set: { rotatedAt: new Date(Date.now() - 25000) } });

    const reuse = await request(ctx.app)
      .post('/api/v1/auth/refresh')
      .set('Origin', 'http://localhost:5173')
      .set('Cookie', cookie1);
    expect(reuse.status).toBe(401);
    expect(reuse.body.error.code).toBe('SESSION_REVOKED');

    // Even cookie2 is now invalid because session was revoked
    const afterRevoke = await request(ctx.app)
      .post('/api/v1/auth/refresh')
      .set('Origin', 'http://localhost:5173')
      .set('Cookie', cookie2);
    expect(afterRevoke.status).toBe(401);
  });

  it('IT-SES-06: multi-device login keeps two sessions independent and supports logout-all', async () => {
    const u = await createAndLoginUser(ctx.app, ctx.models.User, { email: 'multi@test.resqnet.app' });
    const login2 = await request(ctx.app)
      .post('/api/v1/auth/login')
      .send({ email: 'multi@test.resqnet.app', password: u.password });
    expect(login2.status).toBe(200);

    const sessionsRes = await request(ctx.app)
      .get('/api/v1/auth/sessions')
      .set('Authorization', `Bearer ${u.accessToken}`);
    expect(sessionsRes.status).toBe(200);
    expect(sessionsRes.body.data.length).toBe(2);

    const logoutAll = await request(ctx.app)
      .post('/api/v1/auth/logout-all')
      .set('Authorization', `Bearer ${u.accessToken}`);
    expect(logoutAll.status).toBe(204);

    // Second device token is now immediately rejected
    const me2 = await request(ctx.app)
      .get('/api/v1/auth/me')
      .set('Authorization', `Bearer ${login2.body.data.accessToken}`);
    expect(me2.status).toBe(401);
    expect(me2.body.error.code).toBe('SESSION_REVOKED');
  });

  it('SEC-AUTH-04 & IT-ERR-01..04: rejects alg:none JWT, malformed JSON -> 400, no stack leak', async () => {
    const algNoneToken = jwt.sign({ sub: '123', sid: 'abc', role: 'eoc' }, null, { algorithm: 'none' });
    const r = await request(ctx.app).get('/api/v1/auth/me').set('Authorization', `Bearer ${algNoneToken}`);
    expect(r.status).toBe(401);
    expect(r.body.error.code).toBe('TOKEN_INVALID');

    const badJson = await request(ctx.app)
      .post('/api/v1/auth/login')
      .set('Content-Type', 'application/json')
      .send('{"email":');
    expect(badJson.status).toBe(400);
    expect(badJson.body.error.code).toBe('INVALID_JSON');
    expect(JSON.stringify(badJson.body)).not.toContain('stack');
    expect(badJson.headers['x-request-id']).toBeTruthy();
  });

  it('IT-ERR-04 (F-11): valid token with DB error returns 503 DATABASE_UNAVAILABLE, not 401', async () => {
    const u = await createAndLoginUser(ctx.app, ctx.models.User);
    const origFindById = ctx.models.User.findById;
    ctx.models.User.findById = () => ({
      select: () => ({
        lean: async () => {
          const err = new Error('connect ECONNREFUSED');
          err.name = 'MongoNetworkError';
          throw err;
        },
      }),
    });

    try {
      const res = await request(ctx.app)
        .get('/api/v1/auth/me')
        .set('Authorization', `Bearer ${u.accessToken}`);
      expect(res.status).toBe(503);
      expect(res.body.error.code).toBe('DATABASE_UNAVAILABLE');
    } finally {
      ctx.models.User.findById = origFindById;
    }
  });
});
