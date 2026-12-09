import { describe, it, expect, beforeAll, afterAll, beforeEach } from 'vitest';
import request from 'supertest';
const { startTestDb, stopTestDb, clearTestDb, syncAllIndexes } = require('../helpers/db');
const { createTestApp } = require('../helpers/app');
const { createAndLoginUser } = require('../helpers/auth');
const { buildIncidentPayload, newIdempotencyKey } = require('../helpers/builders');

// DB-backed regression tests for defects fixed during the QA pass (IDs match the test report).
describe('QA regressions (real MongoDB replica set)', () => {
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
    ctx.services.rateLimitService.clearAll();
  });

  async function createIncident(user, overrides = {}) {
    const res = await request(ctx.app)
      .post('/api/v1/incidents')
      .set('Authorization', `Bearer ${user.accessToken}`)
      .set('Idempotency-Key', newIdempotencyKey())
      .send(buildIncidentPayload(overrides));
    expect(res.status).toBe(201);
    return res.body.data;
  }

  it('QA-01: one team claiming 6 DIFFERENT incidents concurrently never exceeds MAX_ACTIVE_ASSIGNMENTS (3)', async () => {
    for (let round = 0; round < 5; round += 1) {
      await clearTestDb();
      const reporters = await Promise.all(Array.from({ length: 6 }, () => createAndLoginUser(ctx.app, ctx.models.User, { role: 'citizen' })));
      const incidents = [];
      for (const r of reporters) incidents.push(await createIncident(r));
      const team = await createAndLoginUser(ctx.app, ctx.models.User, { role: 'rescue_team', verificationStatus: 'approved' });

      const results = await Promise.all(
        incidents.map((inc) =>
          request(ctx.app).post(`/api/v1/incidents/${inc.id}/claim`).set('Authorization', `Bearer ${team.accessToken}`).send({})
        )
      );
      const ok = results.filter((r) => r.status === 200);
      const limited = results.filter((r) => r.status === 409 && r.body.error.code === 'ASSIGNMENT_LIMIT_REACHED');
      expect(ok.length).toBe(3);
      expect(limited.length).toBe(3);
      const active = await ctx.models.Incident.countDocuments({ assignedTeam: team.id, status: { $in: ['dispatched', 'in_progress'] } });
      expect(active).toBe(3);
    }
  });

  it('QA-03: 10 concurrent full-weight votes are all reflected in the crowd summary', async () => {
    const reporter = await createAndLoginUser(ctx.app, ctx.models.User, { role: 'citizen' });
    const inc = await createIncident(reporter);
    const voters = await Promise.all(Array.from({ length: 10 }, () => createAndLoginUser(ctx.app, ctx.models.User, { role: 'citizen' })));
    const res = await Promise.all(
      voters.map((v) =>
        request(ctx.app)
          .put(`/api/v1/incidents/${inc.id}/votes/me`)
          .set('Authorization', `Bearer ${v.accessToken}`)
          .send({ vote: 'confirm', location: { lng: 72.8339, lat: 19.0016 } })
      )
    );
    expect(res.every((r) => r.status === 200)).toBe(true);
    const stored = await ctx.models.Incident.findById(inc.id).lean();
    expect(await ctx.models.IncidentVote.countDocuments({ incident: inc.id })).toBe(10);
    expect(stored.crowdSummary.confirmCount).toBe(10);
    expect(stored.crowdSummary.confirmVoters).toBe(10);
  });

  it('QA-05: GET detail returns myVote/canVote to a voter; withdraw on a closed incident is refused', async () => {
    const reporter = await createAndLoginUser(ctx.app, ctx.models.User, { role: 'citizen' });
    const voter = await createAndLoginUser(ctx.app, ctx.models.User, { role: 'citizen' });
    const inc = await createIncident(reporter);
    const before = await request(ctx.app).get(`/api/v1/incidents/${inc.id}`).set('Authorization', `Bearer ${voter.accessToken}`);
    expect(before.body.data.view).toBe('public');
    expect(before.body.data.canVote).toBe(true);
    expect(before.body.data.myVote).toBeNull();
    await request(ctx.app).put(`/api/v1/incidents/${inc.id}/votes/me`).set('Authorization', `Bearer ${voter.accessToken}`).send({ vote: 'dispute' });
    const after = await request(ctx.app).get(`/api/v1/incidents/${inc.id}`).set('Authorization', `Bearer ${voter.accessToken}`);
    expect(after.body.data.myVote).toBe('dispute');
    expect(after.body.data.title).toBeUndefined();

    await ctx.models.Incident.updateOne({ _id: inc.id }, { $set: { status: 'resolved' } });
    const withdraw = await request(ctx.app).delete(`/api/v1/incidents/${inc.id}/votes/me`).set('Authorization', `Bearer ${voter.accessToken}`);
    expect(withdraw.status).toBe(409);
    expect(withdraw.body.error.code).toBe('VOTING_CLOSED');
  });

  it('QA-04: scope=nearby cannot list closed incidents via ?status=', async () => {
    const reporter = await createAndLoginUser(ctx.app, ctx.models.User, { role: 'citizen' });
    const other = await createAndLoginUser(ctx.app, ctx.models.User, { role: 'citizen' });
    const inc = await createIncident(reporter);
    await ctx.models.Incident.updateOne({ _id: inc.id }, { $set: { status: 'rejected' } });
    const res = await request(ctx.app).get('/api/v1/incidents?scope=nearby&status=rejected').set('Authorization', `Bearer ${other.accessToken}`);
    expect(res.status).toBe(200);
    expect(res.body.data).toHaveLength(0);
    const box = await request(ctx.app)
      .get('/api/v1/incidents?scope=nearby&bbox=72.80,18.98,72.86,19.03')
      .set('Authorization', `Bearer ${other.accessToken}`);
    expect(box.status).toBe(200);
  });

  it('QA-02: claimable pagination returns every incident exactly once (escalated first)', async () => {
    // Several reporters: one citizen may only file 5 non-SOS reports per 10 minutes.
    const reporters = await Promise.all(Array.from({ length: 3 }, () => createAndLoginUser(ctx.app, ctx.models.User, { role: 'citizen' })));
    const team = await createAndLoginUser(ctx.app, ctx.models.User, { role: 'rescue_team', verificationStatus: 'approved' });
    const ids = [];
    for (let i = 0; i < 9; i += 1) {
      const inc = await createIncident(reporters[i % 3], i % 3 === 0 ? { type: 'sos', title: `SOS ${i} trapped` } : { title: `Report ${i}` });
      ids.push(inc.id);
    }
    const seen = [];
    let cursor = null;
    for (let page = 0; page < 10; page += 1) {
      const res = await request(ctx.app)
        .get(`/api/v1/incidents?scope=claimable&limit=2${cursor ? `&cursor=${cursor}` : ''}`)
        .set('Authorization', `Bearer ${team.accessToken}`);
      expect(res.status).toBe(200);
      seen.push(...res.body.data.map((d) => d.id));
      cursor = res.body.meta.nextCursor;
      if (!cursor) break;
    }
    expect(new Set(seen).size).toBe(seen.length);
    expect(seen.sort()).toEqual([...ids].sort());
  });

  it('QA-10: absolute occupancy update (Save Occupancy) succeeds and still enforces capacity', async () => {
    const staff = await createAndLoginUser(ctx.app, ctx.models.User, { role: 'shelter', verificationStatus: 'approved' });
    const created = await request(ctx.app)
      .post('/api/v1/facilities')
      .set('Authorization', `Bearer ${staff.accessToken}`)
      .send({ type: 'shelter', name: 'QA Shelter', location: { lng: 72.85, lat: 19.05 }, capacityTotal: 40 });
    expect(created.status).toBe(201);
    const fac = created.body.data;
    const ok = await request(ctx.app)
      .put(`/api/v1/facilities/${fac.id}/occupancy`)
      .set('Authorization', `Bearer ${staff.accessToken}`)
      .send({ capacityUsed: 25, expectedRevision: fac.revision });
    expect(ok.status).toBe(200);
    expect(ok.body.data.capacityUsed).toBe(25);
    const over = await request(ctx.app)
      .put(`/api/v1/facilities/${fac.id}/occupancy`)
      .set('Authorization', `Bearer ${staff.accessToken}`)
      .send({ capacityUsed: 41, expectedRevision: ok.body.data.revision });
    expect(over.status).toBe(409);
    expect(over.body.error.code).toBe('CAPACITY_EXCEEDED');
  });

  it('QA-33: votes live in incident_votes; migration 013 moves pluralised incidentvotes and recomputes crowdSummary', async () => {
    const mongoose = require('mongoose');
    const migration013 = require('../../scripts/migrations/013-incident-votes-collection-name');
    expect(ctx.models.IncidentVote.collection.collectionName).toBe('incident_votes');
    const db = mongoose.connection.db;
    const reporter = await createAndLoginUser(ctx.app, ctx.models.User, { role: 'citizen' });
    const inc = await createIncident(reporter);
    const incId = new mongoose.Types.ObjectId(inc.id);
    const voterA = new mongoose.Types.ObjectId();
    const voterB = new mongoose.Types.ObjectId();
    const t = Date.now();
    // vote A already in the new collection (newer) and an older copy in the old one; vote B only in the old one
    await db.collection('incident_votes').insertOne({ incident: incId, voter: voterA, vote: 'dispute', weight: 1, voterRoleAtVote: 'citizen', createdAt: new Date(t), updatedAt: new Date(t) });
    await db.collection('incidentvotes').insertMany([
      { incident: incId, voter: voterA, vote: 'confirm', weight: 1, voterRoleAtVote: 'citizen', createdAt: new Date(t - 5000), updatedAt: new Date(t - 5000) },
      { incident: incId, voter: voterB, vote: 'confirm', weight: 1, voterRoleAtVote: 'citizen', createdAt: new Date(t - 5000), updatedAt: new Date(t - 5000) },
    ]);
    const res = await migration013.up(db, { dryRun: false });
    expect(res).toMatchObject({ moved: 1, keptExisting: 1, incidentsRecomputed: 1 });
    await expect(migration013.verify(db)).resolves.toBe(true);
    const votes = await ctx.models.IncidentVote.find({ incident: incId }).lean();
    expect(votes.map((v) => v.vote).sort()).toEqual(['confirm', 'dispute']);
    const stored = await ctx.models.Incident.findById(incId).lean();
    expect(stored.crowdSummary).toMatchObject({ confirmCount: 1, disputeCount: 1 });
    // idempotent: second run is a no-op
    expect(await migration013.up(db, { dryRun: false })).toMatchObject({ moved: 0 });
  });

  it('QA-34: a second verification submission while pending is rejected before the upload is linked', async () => {
    const mongoose = require('mongoose');
    const team = await createAndLoginUser(ctx.app, ctx.models.User, { role: 'rescue_team', verificationStatus: 'pending' });
    const png = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==', 'base64');
    const up = await request(ctx.app)
      .post('/api/v1/uploads')
      .set('Authorization', `Bearer ${team.accessToken}`)
      .field('purpose', 'verification_document')
      .attach('file', png, { filename: 'licence.png', contentType: 'image/png' });
    expect(up.status).toBe(201);
    const fileId = up.body.data.id || up.body.data.fileId;
    // The route's permission check already answers 403 for a pending account; the service-level
    // guard matters when two submissions race past it, so call the service directly here.
    const actor = { id: String(team.user.id || team.user._id), role: 'rescue_team', accountStatus: 'active', verification: 'not_submitted' };
    await expect(ctx.services.verificationService.submit(actor, { fileId })).rejects.toMatchObject({ code: 'CONFLICT' });
    const meta = await mongoose.connection.db.collection('uploads.files').findOne({ _id: new mongoose.Types.ObjectId(fileId) });
    expect(meta.metadata.linkedTo ?? null).toBeNull();
  });

  it('QA-35: crossed merges A->B and B->A never leave both incidents merged (30 rounds)', async () => {
    const eoc = await createAndLoginUser(ctx.app, ctx.models.User, { role: 'eoc' });
    const reporters = await Promise.all(Array.from({ length: 12 }, () => createAndLoginUser(ctx.app, ctx.models.User, { role: 'citizen' })));
    let bothMerged = 0;
    let oneMerged = 0;
    for (let round = 0; round < 30; round += 1) {
      const a = await createIncident(reporters[(round * 2) % 12], { title: `Cross A ${round}` });
      const b = await createIncident(reporters[(round * 2 + 1) % 12], { title: `Cross B ${round}` });
      const send = (src, dst) => request(ctx.app)
        .post(`/api/v1/incidents/${src.id}/merge`)
        .set('Authorization', `Bearer ${eoc.accessToken}`)
        .send({ targetId: dst.id, reason: 'Crossed merge regression', expectedRevision: src.revision });
      const [r1, r2] = await Promise.all([send(a, b), send(b, a)]);
      expect([r1.status, r2.status].every((st) => st === 200 || st === 409)).toBe(true);
      const [A, B] = await Promise.all([ctx.models.Incident.findById(a.id).lean(), ctx.models.Incident.findById(b.id).lean()]);
      if (A.status === 'merged' && B.status === 'merged') bothMerged += 1;
      if ((A.status === 'merged') !== (B.status === 'merged')) oneMerged += 1;
    }
    expect(bothMerged).toBe(0);
    expect(oneMerged).toBeGreaterThan(0);
  }, 120000);

  it('QA-32: retries with the same Idempotency-Key do not consume the per-user report quota', async () => {
    const user = await createAndLoginUser(ctx.app, ctx.models.User, { role: 'citizen' });
    const key = newIdempotencyKey();
    const payload = buildIncidentPayload();
    const send = (k) => request(ctx.app).post('/api/v1/incidents').set('Authorization', `Bearer ${user.accessToken}`).set('Idempotency-Key', k).send(payload);
    // 8 copies of the same request in parallel (e.g. a client retrying after timeouts)
    const copies = await Promise.all(Array.from({ length: 8 }, () => send(key)));
    expect(copies.map((r) => r.status).sort()).toEqual([200, 200, 200, 200, 200, 200, 200, 201]);
    expect(new Set(copies.map((r) => r.body.data.id)).size).toBe(1);
    // 4 more distinct reports still fit in the 5-per-10-minutes window, the 6th does not
    for (let i = 0; i < 4; i += 1) expect((await send(newIdempotencyKey())).status).toBe(201);
    expect((await send(newIdempotencyKey())).status).toBe(429);
  });

  it('QA-08: one uploaded photo cannot be attached to two concurrently created incidents', async () => {
    const user = await createAndLoginUser(ctx.app, ctx.models.User, { role: 'citizen' });
    const png = Buffer.from('89504e470d0a1a0a0000000d49484452000000010000000108060000001f15c4890000000d49444154789c6360000000000500010d0a2db40000000049454e44ae426082', 'hex');
    const up = await request(ctx.app).post('/api/v1/uploads').set('Authorization', `Bearer ${user.accessToken}`).field('purpose', 'incident_photo').attach('file', png, 'a.png');
    expect(up.status).toBe(201);
    const results = await Promise.all(
      [0, 1].map(() =>
        request(ctx.app)
          .post('/api/v1/incidents')
          .set('Authorization', `Bearer ${user.accessToken}`)
          .set('Idempotency-Key', newIdempotencyKey())
          .send(buildIncidentPayload({ attachmentIds: [up.body.data.fileId] }))
      )
    );
    const statuses = results.map((r) => r.status).sort();
    expect(statuses).toEqual([201, 422]);
  });
});
