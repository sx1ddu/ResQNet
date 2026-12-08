import { describe, it, expect, beforeAll, afterAll, beforeEach } from 'vitest';
const request = require('supertest');
const { startTestDb, stopTestDb, clearTestDb, syncAllIndexes } = require('../helpers/db');
const { createTestApp } = require('../helpers/app');
const { createAndLoginUser } = require('../helpers/auth');
const { buildIncidentPayload, newIdempotencyKey } = require('../helpers/builders');

describe('Incidents, State Machine, Duplicates, Verification & Security (IT-INC-*, IT-DUP-*, IT-VER-*, SEC-*)', () => {
  let ctx;
  let citizen;
  let otherCitizen;
  let eoc;
  let rescue;
  let pendingRescue;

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
    citizen = await createAndLoginUser(ctx.app, ctx.models.User, { role: 'citizen', email: 'cit1@test.resqnet.app' });
    otherCitizen = await createAndLoginUser(ctx.app, ctx.models.User, { role: 'citizen', email: 'cit2@test.resqnet.app' });
    eoc = await createAndLoginUser(ctx.app, ctx.models.User, { role: 'eoc', email: 'eoc@test.resqnet.app' });
    rescue = await createAndLoginUser(ctx.app, ctx.models.User, {
      role: 'rescue_team',
      verificationStatus: 'approved',
      email: 'rescue@test.resqnet.app',
      organizationName: 'Alpha Rescue',
    });
    pendingRescue = await createAndLoginUser(ctx.app, ctx.models.User, {
      role: 'rescue_team',
      verificationStatus: 'pending',
      email: 'pending@test.resqnet.app',
    });
  });

  it('IT-INC-01..08: idempotent incident creation, SOS floor, strict mass-assignment rejection, and role-projected reads', async () => {
    // Reject mass assignment (F-03/F-04)
    const massAssign = await request(ctx.app)
      .post('/api/v1/incidents')
      .set('Authorization', `Bearer ${citizen.accessToken}`)
      .set('Idempotency-Key', newIdempotencyKey())
      .send({ ...buildIncidentPayload(), severity: 'critical', status: 'verified' });
    expect(massAssign.status).toBe(400);

    // SOS enforces high floor even if reporter selects low
    const key = newIdempotencyKey();
    const sosRes = await request(ctx.app)
      .post('/api/v1/incidents')
      .set('Authorization', `Bearer ${citizen.accessToken}`)
      .set('Idempotency-Key', key)
      .send(buildIncidentPayload({ type: 'sos', reportedSeverity: 'low' }));
    expect(sosRes.status).toBe(201);
    expect(sosRes.body.data.severity).toBe('high');

    // Same Idempotency-Key replays 200 with same ID
    const replay = await request(ctx.app)
      .post('/api/v1/incidents')
      .set('Authorization', `Bearer ${citizen.accessToken}`)
      .set('Idempotency-Key', key)
      .send(buildIncidentPayload({ type: 'sos', reportedSeverity: 'low' }));
    expect(replay.status).toBe(200);
    expect(replay.headers['idempotent-replayed']).toBe('true');
    expect(replay.body.data.id).toBe(sosRes.body.data.id);

    // Other citizen gets public projection (no title/description/reporter!)
    const otherRead = await request(ctx.app)
      .get(`/api/v1/incidents/${sosRes.body.data.id}`)
      .set('Authorization', `Bearer ${otherCitizen.accessToken}`);
    expect(otherRead.status).toBe(200);
    expect(otherRead.body.data.title).toBeUndefined();
    expect(otherRead.body.data.description).toBeUndefined();
    expect(otherRead.body.data.approxLocation).toBeDefined();

    // Citizen cannot list scope=all
    const forbiddenScope = await request(ctx.app)
      .get('/api/v1/incidents?scope=all')
      .set('Authorization', `Bearer ${citizen.accessToken}`);
    expect(forbiddenScope.status).toBe(403);
  });

  it('IT-INC-10..16 & SEC-INJ-01: enforces state machine transitions, revision conflicts, and rejects NoSQL operator injection', async () => {
    const created = await request(ctx.app)
      .post('/api/v1/incidents')
      .set('Authorization', `Bearer ${citizen.accessToken}`)
      .set('Idempotency-Key', newIdempotencyKey())
      .send(buildIncidentPayload());
    const incId = created.body.data.id;

    // Operator injection in query -> 400 VALIDATION_FAILED
    const inj = await request(ctx.app)
      .get('/api/v1/incidents?scope=all&status[$ne]=x')
      .set('Authorization', `Bearer ${eoc.accessToken}`);
    expect(inj.status).toBe(400);

    // Illegal transition reported -> resolved
    const illegal = await request(ctx.app)
      .post(`/api/v1/incidents/${incId}/transitions`)
      .set('Authorization', `Bearer ${eoc.accessToken}`)
      .send({ to: 'resolved', expectedRevision: 0, resolution: { code: 'assisted' } });
    expect(illegal.status).toBe(409);
    expect(illegal.body.error.code).toBe('ILLEGAL_TRANSITION');

    // Valid T1 reported -> acknowledged
    const ack = await request(ctx.app)
      .post(`/api/v1/incidents/${incId}/transitions`)
      .set('Authorization', `Bearer ${eoc.accessToken}`)
      .send({ to: 'acknowledged', expectedRevision: 0 });
    expect(ack.status).toBe(200);
    expect(ack.body.data.status).toBe('acknowledged');
    expect(ack.body.data.revision).toBe(1);

    // Stale revision -> 409 STALE_REVISION
    const stale = await request(ctx.app)
      .post(`/api/v1/incidents/${incId}/transitions`)
      .set('Authorization', `Bearer ${eoc.accessToken}`)
      .send({ to: 'rejected', reason: 'Duplicate report test', expectedRevision: 0 });
    expect(stale.status).toBe(409);
    expect(stale.body.error.code).toBe('STALE_REVISION');

    // Unapproved rescue team cannot claim -> 403
    const unverifiedClaim = await request(ctx.app)
      .post(`/api/v1/incidents/${incId}/claim`)
      .set('Authorization', `Bearer ${pendingRescue.accessToken}`)
      .send({});
    expect(unverifiedClaim.status).toBe(403);

    // Approved rescue team claims -> dispatched, escalation cleared
    const claimed = await request(ctx.app)
      .post(`/api/v1/incidents/${incId}/claim`)
      .set('Authorization', `Bearer ${rescue.accessToken}`)
      .send({});
    expect(claimed.status).toBe(200);
    expect(claimed.body.data.status).toBe('dispatched');
    expect(claimed.body.data.escalated).toBe(false);

    // Rescue team cannot reject active incident -> 403
    const rescueReject = await request(ctx.app)
      .post(`/api/v1/incidents/${incId}/authority-decisions`)
      .set('Authorization', `Bearer ${rescue.accessToken}`)
      .send({ decision: 'rejected', note: 'Trying to reject', expectedRevision: claimed.body.data.revision });
    expect(rescueReject.status).toBe(403);

    // EOC cannot reject while dispatched -> 409 INCIDENT_ACTIVE
    const eocRejectActive = await request(ctx.app)
      .post(`/api/v1/incidents/${incId}/authority-decisions`)
      .set('Authorization', `Bearer ${eoc.accessToken}`)
      .send({ decision: 'rejected', note: 'Must unassign first', expectedRevision: claimed.body.data.revision });
    expect(eocRejectActive.status).toBe(409);
    expect(eocRejectActive.body.error.code).toBe('INCIDENT_ACTIVE');
  });

  it('IT-DUP-01..07: advisory duplicate suggestion never auto-merges; EOC merge & unmerge work safely', async () => {
    const p1 = await request(ctx.app)
      .post('/api/v1/incidents')
      .set('Authorization', `Bearer ${citizen.accessToken}`)
      .set('Idempotency-Key', newIdempotencyKey())
      .send(
        buildIncidentPayload({
          category: 'flood',
          title: 'Severe flooding near Hindmata bridge',
          description: 'Floodwater rising quickly near Hindmata bridge with families stranded.',
        })
      );
    expect(p1.status).toBe(201);

    const p2 = await request(ctx.app)
      .post('/api/v1/incidents')
      .set('Authorization', `Bearer ${otherCitizen.accessToken}`)
      .set('Idempotency-Key', newIdempotencyKey())
      .send(
        buildIncidentPayload({
          category: 'flood',
          title: 'Severe flooding near Hindmata bridge',
          description: 'Floodwater rising quickly near Hindmata bridge residents trapped.',
          location: { lng: 72.834, lat: 19.0017, source: 'pin' },
        })
      );
    expect(p2.status).toBe(201);
    expect(p2.body.data.status).toBe('reported'); // Never auto-merged!

    const eocView = await request(ctx.app)
      .get(`/api/v1/incidents/${p2.body.data.id}`)
      .set('Authorization', `Bearer ${eoc.accessToken}`);
    expect(eocView.body.data.duplicateSuggestion?.status).toBe('open');
    expect(String(eocView.body.data.duplicateSuggestion?.candidateId)).toBe(p1.body.data.id);

    // EOC merges p2 into p1
    const merged = await request(ctx.app)
      .post(`/api/v1/incidents/${p2.body.data.id}/merge`)
      .set('Authorization', `Bearer ${eoc.accessToken}`)
      .send({
        targetId: p1.body.data.id,
        reason: 'Confirmed duplicate report of Hindmata flooding',
        expectedRevision: eocView.body.data.revision,
      });
    expect(merged.status).toBe(200);
    expect(merged.body.data.status).toBe('merged');
    expect(merged.body.data.duplicateOf).toBe(p1.body.data.id);

    // Summary excludes merged/rejected (F-41)
    const summary = await request(ctx.app)
      .get('/api/v1/incidents/summary')
      .set('Authorization', `Bearer ${eoc.accessToken}`);
    expect(summary.status).toBe(200);
    expect(summary.body.data.openTotal).toBe(1);
    expect(summary.body.data.mergedCount).toBe(1);

    // Unmerge restores to reported
    const unmerged = await request(ctx.app)
      .post(`/api/v1/incidents/${p2.body.data.id}/unmerge`)
      .set('Authorization', `Bearer ${eoc.accessToken}`)
      .send({
        reason: 'Separate street incident verified on review',
        expectedRevision: merged.body.data.revision,
      });
    expect(unmerged.status).toBe(200);
    expect(unmerged.body.data.status).toBe('reported');
    expect(unmerged.body.data.duplicateOf).toBeNull();
  });

  it('IT-VERIF-01..05: organisation verification queue excludes citizens and prevents double decision', async () => {
    // Citizen cannot submit verification
    const citAttempt = await request(ctx.app)
      .post('/api/v1/me/verification-document')
      .set('Authorization', `Bearer ${citizen.accessToken}`)
      .send({ fileId: '650000000000000000000001' });
    expect(citAttempt.status).toBe(403);

    // EOC approving non-org returns 404
    const approveCitizen = await request(ctx.app)
      .post(`/api/v1/verification/submissions/${citizen.id}/decision`)
      .set('Authorization', `Bearer ${eoc.accessToken}`)
      .send({ decision: 'approved' });
    expect(approveCitizen.status).toBe(404);

    // EOC approves pending rescue team -> 200; second decision -> 409 NOT_PENDING
    const approve1 = await request(ctx.app)
      .post(`/api/v1/verification/submissions/${pendingRescue.id}/decision`)
      .set('Authorization', `Bearer ${eoc.accessToken}`)
      .send({ decision: 'approved', note: 'Verified registration' });
    expect(approve1.status).toBe(200);
    expect(approve1.body.data.email).toBe('pending@test.resqnet.app');
    expect(approve1.body.data.verification.status).toBe('approved');

    const approve2 = await request(ctx.app)
      .post(`/api/v1/verification/submissions/${pendingRescue.id}/decision`)
      .set('Authorization', `Bearer ${eoc.accessToken}`)
      .send({ decision: 'rejected', note: 'Trying double decision' });
    expect(approve2.status).toBe(409);
    expect(approve2.body.error.code).toBe('NOT_PENDING');
  });
});
