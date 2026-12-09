import { describe, it, expect, beforeAll, afterAll, beforeEach } from 'vitest';
import request from 'supertest';
const { startTestDb, stopTestDb, clearTestDb, syncAllIndexes } = require('../helpers/db');
const { createTestApp } = require('../helpers/app');
const { createAndLoginUser } = require('../helpers/auth');
const { buildIncidentPayload, newIdempotencyKey } = require('../helpers/builders');

describe('Concurrency Suite (CT-01..CT-09)', () => {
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

  it('CT-01: 15 parallel rescue claims -> exactly 1 succeeds (200), 14 get 409 ALREADY_ASSIGNED', async () => {
    const citizen = await createAndLoginUser(ctx.app, ctx.models.User, { role: 'citizen' });
    const teams = await Promise.all(
      Array.from({ length: 15 }, (_, i) =>
        createAndLoginUser(ctx.app, ctx.models.User, {
          role: 'rescue_team',
          verificationStatus: 'approved',
          organizationName: `Team ${i + 1}`,
        })
      )
    );

    const created = await request(ctx.app)
      .post('/api/v1/incidents')
      .set('Authorization', `Bearer ${citizen.accessToken}`)
      .set('Idempotency-Key', newIdempotencyKey())
      .send(buildIncidentPayload());
    const incId = created.body.data.id;

    const results = await Promise.all(
      teams.map((t) =>
        request(ctx.app)
          .post(`/api/v1/incidents/${incId}/claim`)
          .set('Authorization', `Bearer ${t.accessToken}`)
          .send({})
      )
    );

    const successes = results.filter((r) => r.status === 200);
    const conflicts = results.filter((r) => r.status === 409);
    expect(successes.length).toBe(1);
    expect(conflicts.length).toBe(14);
    expect(conflicts.every((r) => r.body.error.code === 'ALREADY_ASSIGNED')).toBe(true);

    const stored = await ctx.models.Incident.findById(incId).lean();
    const claimEntries = stored.timeline.filter((t) => t.eventType === 'claimed');
    expect(claimEntries.length).toBe(1);
  });

  it('CT-02: 10 parallel votes by same user produce 1 IncidentVote; 5 parallel distinct voters match crowdSummary', async () => {
    const citizen = await createAndLoginUser(ctx.app, ctx.models.User, { role: 'citizen' });
    const created = await request(ctx.app)
      .post('/api/v1/incidents')
      .set('Authorization', `Bearer ${citizen.accessToken}`)
      .set('Idempotency-Key', newIdempotencyKey())
      // Reporter GPS at the scene (proximity signal 1). Without it the approved trust formula
      // gives 58 (< 60) even with 5 confirmations, so the scenario must state it explicitly.
      .send(buildIncidentPayload({ reporterLocation: { lng: 72.834, lat: 19.0016, accuracyMeters: 10 } }));
    const incId = created.body.data.id;

    const voter1 = await createAndLoginUser(ctx.app, ctx.models.User, { role: 'citizen' });
    await Promise.all(
      Array.from({ length: 10 }, () =>
        request(ctx.app)
          .put(`/api/v1/incidents/${incId}/votes/me`)
          .set('Authorization', `Bearer ${voter1.accessToken}`)
          .send({ vote: 'confirm', location: { lng: 72.834, lat: 19.002 } })
      )
    );

    const otherVoters = await Promise.all(
      Array.from({ length: 4 }, () => createAndLoginUser(ctx.app, ctx.models.User, { role: 'citizen' }))
    );
    await Promise.all(
      otherVoters.map((v) =>
        request(ctx.app)
          .put(`/api/v1/incidents/${incId}/votes/me`)
          .set('Authorization', `Bearer ${v.accessToken}`)
          .send({ vote: 'confirm', location: { lng: 72.834, lat: 19.002 } })
      )
    );

    const voteDocs = await ctx.models.IncidentVote.countDocuments({ incident: incId });
    expect(voteDocs).toBe(5);
    const inc = await ctx.models.Incident.findById(incId).lean();
    expect(inc.crowdSummary.confirmCount).toBe(5);
    expect(inc.verification.trustState).toBe('verified');
  });

  it('CT-03: 10 parallel create requests with same Idempotency-Key create exactly 1 incident', async () => {
    const citizen = await createAndLoginUser(ctx.app, ctx.models.User, { role: 'citizen' });
    const key = newIdempotencyKey();
    const payload = buildIncidentPayload();

    const results = await Promise.all(
      Array.from({ length: 10 }, () =>
        request(ctx.app)
          .post('/api/v1/incidents')
          .set('Authorization', `Bearer ${citizen.accessToken}`)
          .set('Idempotency-Key', key)
          .send(payload)
      )
    );

    expect(results.every((r) => r.status === 200 || r.status === 201)).toBe(true);
    const ids = new Set(results.map((r) => r.body.data.id));
    expect(ids.size).toBe(1);
    const count = await ctx.models.Incident.countDocuments({ reportedBy: citizen.id, idempotencyKey: key });
    expect(count).toBe(1);
  });

  it('CT-04 & CT-08: 50 parallel +1 deltas on 40-capacity shelter -> 40 succeed, 10 get 409; 5 parallel creates -> 1 succeeds', async () => {
    const staff = await createAndLoginUser(ctx.app, ctx.models.User, {
      role: 'shelter',
      verificationStatus: 'approved',
    });

    const creates = await Promise.all(
      Array.from({ length: 5 }, () =>
        request(ctx.app)
          .post('/api/v1/facilities')
          .set('Authorization', `Bearer ${staff.accessToken}`)
          .send({
            type: 'shelter',
            name: 'Capacity Shelter',
            location: { lng: 72.86, lat: 19.06 },
            capacityTotal: 40,
          })
      )
    );
    expect(creates.filter((r) => r.status === 201).length).toBe(1);
    expect(creates.filter((r) => r.status === 409).length).toBe(4);
    const facId = creates.find((r) => r.status === 201).body.data.id;

    const deltas = await Promise.all(
      Array.from({ length: 50 }, () =>
        request(ctx.app)
          .put(`/api/v1/facilities/${facId}/occupancy`)
          .set('Authorization', `Bearer ${staff.accessToken}`)
          .send({ delta: 1, expectedRevision: 0 })
      )
    );

    expect(deltas.filter((r) => r.status === 200).length).toBe(40);
    expect(deltas.filter((r) => r.status === 409).length).toBe(10);

    const stored = await ctx.models.Facility.findById(facId).lean();
    expect(stored.capacityUsed).toBe(40);
    expect(stored.status).toBe('full');
  });

  it('CT-05 & CT-06: concurrent resolve transitions allow 1; crossed merges (A->B and B->A) never create cycles', async () => {
    const citizen = await createAndLoginUser(ctx.app, ctx.models.User, { role: 'citizen' });
    const eoc = await createAndLoginUser(ctx.app, ctx.models.User, { role: 'eoc' });
    const team = await createAndLoginUser(ctx.app, ctx.models.User, {
      role: 'rescue_team',
      verificationStatus: 'approved',
    });

    const incA = (
      await request(ctx.app)
        .post('/api/v1/incidents')
        .set('Authorization', `Bearer ${citizen.accessToken}`)
        .set('Idempotency-Key', newIdempotencyKey())
        .send(buildIncidentPayload({ title: 'Incident Alpha' }))
    ).body.data;
    const incB = (
      await request(ctx.app)
        .post('/api/v1/incidents')
        .set('Authorization', `Bearer ${citizen.accessToken}`)
        .set('Idempotency-Key', newIdempotencyKey())
        .send(buildIncidentPayload({ title: 'Incident Beta' }))
    ).body.data;

    // Crossed merge A->B and B->A simultaneously
    const [m1, m2] = await Promise.all([
      request(ctx.app)
        .post(`/api/v1/incidents/${incA.id}/merge`)
        .set('Authorization', `Bearer ${eoc.accessToken}`)
        .send({ targetId: incB.id, reason: 'Cross merge A to B', expectedRevision: incA.revision }),
      request(ctx.app)
        .post(`/api/v1/incidents/${incB.id}/merge`)
        .set('Authorization', `Bearer ${eoc.accessToken}`)
        .send({ targetId: incA.id, reason: 'Cross merge B to A', expectedRevision: incB.revision }),
    ]);

    const mergedStatuses = [m1.status, m2.status];
    expect(mergedStatuses.filter((s) => s === 200).length).toBeLessThanOrEqual(1);
    const aAfter = await ctx.models.Incident.findById(incA.id).lean();
    const bAfter = await ctx.models.Incident.findById(incB.id).lean();
    expect(aAfter.status === 'merged' && bAfter.status === 'merged').toBe(false);

    // Claim then race two resolves
    const incC = (
      await request(ctx.app)
        .post('/api/v1/incidents')
        .set('Authorization', `Bearer ${citizen.accessToken}`)
        .set('Idempotency-Key', newIdempotencyKey())
        .send(buildIncidentPayload({ title: 'Incident Gamma' }))
    ).body.data;

    const claimed = (
      await request(ctx.app)
        .post(`/api/v1/incidents/${incC.id}/claim`)
        .set('Authorization', `Bearer ${team.accessToken}`)
        .send({})
    ).body.data;

    const [r1, r2] = await Promise.all([
      request(ctx.app)
        .post(`/api/v1/incidents/${incC.id}/transitions`)
        .set('Authorization', `Bearer ${team.accessToken}`)
        .send({ to: 'resolved', expectedRevision: claimed.revision, resolution: { code: 'rescued' } }),
      request(ctx.app)
        .post(`/api/v1/incidents/${incC.id}/transitions`)
        .set('Authorization', `Bearer ${eoc.accessToken}`)
        .send({ to: 'resolved', expectedRevision: claimed.revision, resolution: { code: 'assisted' } }),
    ]);

    expect([r1.status, r2.status].sort()).toEqual([200, 409]);
  });

  it('CT-09: concurrent refresh calls with same cookie allow 1 winner and return 409 REFRESH_RACE without revoking session', async () => {
    const reg = await request(ctx.app).post('/api/v1/auth/register').send({
      name: 'Concurrent User',
      email: 'conc@test.resqnet.app',
      password: 'Strong!Password#2026',
      role: 'citizen',
    });
    const cookie = reg.headers['set-cookie'][0];

    const [ref1, ref2] = await Promise.all([
      request(ctx.app).post('/api/v1/auth/refresh').set('Origin', 'http://localhost:5173').set('Cookie', cookie),
      request(ctx.app).post('/api/v1/auth/refresh').set('Origin', 'http://localhost:5173').set('Cookie', cookie),
    ]);

    expect([ref1.status, ref2.status].sort()).toEqual([200, 409]);
    const winner = ref1.status === 200 ? ref1 : ref2;
    const newCookie = winner.headers['set-cookie'][0];

    // Session remains active with the new cookie
    const nextRef = await request(ctx.app)
      .post('/api/v1/auth/refresh')
      .set('Origin', 'http://localhost:5173')
      .set('Cookie', newCookie);
    expect(nextRef.status).toBe(200);
  });
});
