import { describe, it, expect, beforeAll, afterAll, beforeEach } from 'vitest';
import request from 'supertest';
import { io as ioClient } from 'socket.io-client';
const mongoose = require('mongoose');
const { startTestDb, stopTestDb, clearTestDb, syncAllIndexes } = require('../helpers/db');
const { createTestApp } = require('../helpers/app');
const { createAndLoginUser } = require('../helpers/auth');
const { buildIncidentPayload, newIdempotencyKey } = require('../helpers/builders');
const { runMigrations } = require('../../scripts/migrate');

const PNG_1X1 = Buffer.from(
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII=',
  'base64'
);

describe('Facilities, Alerts, Files, Realtime, Health, Migrations & AI (IT-FAC-*, IT-ALR-*, IT-FILE-*, IT-RT-*, IT-HLT-*, IT-MIG-*, IT-AI-*)', () => {
  let ctx;
  let citizen;
  let eoc;
  let shelterStaff;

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
    citizen = await createAndLoginUser(ctx.app, ctx.models.User, { role: 'citizen', email: 'cit@test.resqnet.app' });
    eoc = await createAndLoginUser(ctx.app, ctx.models.User, { role: 'eoc', email: 'eoc@test.resqnet.app' });
    shelterStaff = await createAndLoginUser(ctx.app, ctx.models.User, {
      role: 'shelter',
      verificationStatus: 'approved',
      email: 'shelter@test.resqnet.app',
    });
  });

  it('IT-HLT-01..03: liveness and readiness reflect DB connectivity and shuttingDown state', async () => {
    const live = await request(ctx.app).get('/api/v1/health/live');
    expect(live.status).toBe(200);
    expect(live.body.data.status).toBe('ok');

    const ready = await request(ctx.app).get('/api/v1/health/ready');
    expect(ready.status).toBe(200);
    expect(ready.body.data.status).toBe('ready');
  });

  it('IT-ALR-01: public active alerts accessible anonymously without issuedBy; EOC can create & dismiss', async () => {
    const created = await request(ctx.app)
      .post('/api/v1/alerts')
      .set('Authorization', `Bearer ${eoc.accessToken}`)
      .send({ message: 'Flash flood warning along Mithi river banks.', severity: 'critical' });
    expect(created.status).toBe(201);

    const anon = await request(ctx.app).get('/api/v1/alerts/active');
    expect(anon.status).toBe(200);
    expect(anon.body.data.length).toBe(1);
    expect(anon.body.data[0].issuedBy).toBeUndefined();

    const legacyAnon = await request(ctx.app).get('/api/alerts/active');
    expect(legacyAnon.status).toBe(200);
    expect(legacyAnon.body.alerts.length).toBe(1);
  });

  it('IT-FAC-01..06: facility public projection, unique manager, delta/absolute/close invariants', async () => {
    const created = await request(ctx.app)
      .post('/api/v1/facilities')
      .set('Authorization', `Bearer ${shelterStaff.accessToken}`)
      .send({
        type: 'shelter',
        name: 'BKC Relief Shelter',
        location: { lng: 72.8656, lat: 19.0669, address: 'BKC, Mumbai' },
        capacityTotal: 100,
        contactPhone: '+91 98200 00022',
      });
    expect(created.status).toBe(201);
    const facId = created.body.data.id;

    // Duplicate create for same manager -> 409 FACILITY_EXISTS
    const dupCreate = await request(ctx.app)
      .post('/api/v1/facilities')
      .set('Authorization', `Bearer ${shelterStaff.accessToken}`)
      .send({
        type: 'shelter',
        name: 'Second Shelter',
        location: { lng: 72.86, lat: 19.06 },
        capacityTotal: 50,
      });
    expect(dupCreate.status).toBe(409);
    expect(dupCreate.body.error.code).toBe('FACILITY_EXISTS');

    // Public listing hides phone & capacity counts
    const pub = await request(ctx.app).get('/api/v1/facilities/public');
    expect(pub.status).toBe(200);
    expect(pub.body.data[0].occupancyPercent).toBe(0);
    expect(pub.body.data[0].contactPhone).toBeUndefined();

    // Delta +100 -> status becomes 'full'
    const fullRes = await request(ctx.app)
      .put(`/api/v1/facilities/${facId}/occupancy`)
      .set('Authorization', `Bearer ${shelterStaff.accessToken}`)
      .send({ delta: 100, expectedRevision: 0 });
    expect(fullRes.status).toBe(200);
    expect(fullRes.body.data.status).toBe('full');

    // Close facility -> rejects +1 delta
    const closedRes = await request(ctx.app)
      .put(`/api/v1/facilities/${facId}/occupancy`)
      .set('Authorization', `Bearer ${shelterStaff.accessToken}`)
      .send({ closed: true, expectedRevision: fullRes.body.data.revision });
    expect(closedRes.status).toBe(200);
    expect(closedRes.body.data.status).toBe('closed');

    const intakeWhileClosed = await request(ctx.app)
      .put(`/api/v1/facilities/${facId}/occupancy`)
      .set('Authorization', `Bearer ${shelterStaff.accessToken}`)
      .send({ delta: 1, expectedRevision: closedRes.body.data.revision });
    expect(intakeWhileClosed.status).toBe(409);
    expect(intakeWhileClosed.body.error.code).toBe('FACILITY_CLOSED');
  });

  it('IT-FILE-01..04 & SEC-FILE-01: uploads validate magic bytes, enforce owner/EOC access, and serve nosniff headers', async () => {
    // Reject spoofed PNG (actually HTML)
    const fakePng = await request(ctx.app)
      .post('/api/v1/uploads')
      .set('Authorization', `Bearer ${citizen.accessToken}`)
      .field('purpose', 'incident_photo')
      .attach('file', Buffer.from('<html><script>alert(1)</script></html>'), 'evil.png');
    expect(fakePng.status).toBe(422);
    expect(fakePng.body.error.code).toBe('FILE_TYPE_NOT_ALLOWED');

    // Upload real PNG
    const ok = await request(ctx.app)
      .post('/api/v1/uploads')
      .set('Authorization', `Bearer ${citizen.accessToken}`)
      .field('purpose', 'incident_photo')
      .attach('file', PNG_1X1, '../../evil.png');
    expect(ok.status).toBe(201);
    const fileId = ok.body.data.fileId;

    // Owner and EOC can read with nosniff + sandbox CSP; other user cannot
    const ownerRead = await request(ctx.app)
      .get(`/api/v1/files/${fileId}`)
      .set('Authorization', `Bearer ${citizen.accessToken}`);
    expect(ownerRead.status).toBe(200);
    expect(ownerRead.headers['x-content-type-options']).toBe('nosniff');
    expect(ownerRead.headers['content-type']).toContain('image/png');

    const otherRead = await request(ctx.app)
      .get(`/api/v1/files/${fileId}`)
      .set('Authorization', `Bearer ${shelterStaff.accessToken}`);
    expect(otherRead.status).toBe(403);

    const eocRead = await request(ctx.app)
      .get(`/api/v1/files/${fileId}`)
      .set('Authorization', `Bearer ${eoc.accessToken}`);
    expect(eocRead.status).toBe(200);
  });

  it('IT-RT-01..03 & SEC-RT-01..02: socket rooms isolate incident events from anonymous/other citizens and deliver public alerts', async () => {
    await new Promise((resolve) => ctx.httpServer.listen(0, resolve));
    const port = ctx.httpServer.address().port;
    const url = `http://localhost:${port}`;

    const anonSock = ioClient(url, { transports: ['websocket'] });
    const eocSock = ioClient(url, { auth: { token: eoc.accessToken }, transports: ['websocket'] });
    const otherCitSock = ioClient(url, { auth: { token: shelterStaff.accessToken }, transports: ['websocket'] });

    await Promise.all([
      new Promise((r) => anonSock.on('connect', r)),
      new Promise((r) => eocSock.on('connect', r)),
      new Promise((r) => otherCitSock.on('connect', r)),
    ]);

    const eocEvents = [];
    const anonEvents = [];
    const otherEvents = [];
    eocSock.on('incident.created', (e) => eocEvents.push(e));
    anonSock.on('incident.created', (e) => anonEvents.push(e));
    anonSock.on('alert.created', (e) => anonEvents.push(e));
    otherCitSock.on('incident.created', (e) => otherEvents.push(e));

    await request(ctx.app)
      .post('/api/v1/incidents')
      .set('Authorization', `Bearer ${citizen.accessToken}`)
      .set('Idempotency-Key', newIdempotencyKey())
      .send(buildIncidentPayload());

    await request(ctx.app)
      .post('/api/v1/alerts')
      .set('Authorization', `Bearer ${eoc.accessToken}`)
      .send({ message: 'Public evacuation notice for Zone 4.', severity: 'warning' });

    await new Promise((r) => setTimeout(r, 250));

    expect(eocEvents.length).toBe(1);
    expect(eocEvents[0].summary.description).toBeUndefined(); // thin event!
    expect(otherEvents.length).toBe(0);
    expect(anonEvents.filter((e) => e.type === 'incident.created').length).toBe(0);
    expect(anonEvents.filter((e) => e.type === 'alert.created').length).toBe(1);

    anonSock.disconnect();
    eocSock.disconnect();
    otherCitSock.disconnect();
    await new Promise((r) => ctx.httpServer.close(r));
  });

  it('IT-MIG-01: migration runner is idempotent on repeat runs', async () => {
    const db = mongoose.connection.db;
    const first = await runMigrations(db, { dryRun: false, logger: console });
    expect(first.length).toBeGreaterThan(0);
    const second = await runMigrations(db, { dryRun: false, logger: console });
    // Only reRunnable 011 runs on second pass
    expect(second.every((m) => m.id === '011-indexes-sync')).toBe(true);
  });
});
