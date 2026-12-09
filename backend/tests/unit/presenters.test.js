import { describe, it, expect } from 'vitest';
const { presentIncident } = require('../../src/http/presenters/incidentPresenter');
const { presentFacility } = require('../../src/http/presenters/facilityPresenter');
const { presentUser } = require('../../src/http/presenters/userPresenter');
const { presentAlert } = require('../../src/http/presenters/alertPresenter');

describe('Role-Aware Presenters (UT-PRES-*)', () => {
  const sampleIncident = {
    _id: '650000000000000000000201',
    type: 'sos',
    title: 'Sensitive Patient Name at Flat 4B',
    description: 'Medical cardiac distress at Flat 4B, phone +91 98200 12345',
    category: 'medical',
    severity: 'critical',
    status: 'dispatched',
    revision: 3,
    location: { type: 'Point', coordinates: [72.8339123, 19.0016789], address: 'Flat 4B, Hindmata', source: 'pin', accuracyMeters: 15 },
    reporterLocation: { coordinates: [72.834, 19.002], accuracyMeters: 10 },
    reportedBy: { _id: '650000000000000000000001', name: 'Aarav', phone: '+91 98200 12345', role: 'citizen' },
    assignedTeam: { _id: '650000000000000000000003', name: 'Rescue Team', organizationName: 'NDRF Unit 4' },
    authorityVerification: { status: 'confirmed', note: 'Internal EOC verification note' },
    verification: { trustScore: 84, trustState: 'highly_trusted', signals: { proximity: 1, proximityMeters: 30 } },
    crowdSummary: { confirmCount: 4, disputeCount: 0, wilsonConfirmLB: 0.51 },
    aiAnalysis: { status: 'completed', provider: 'rules', summary: 'Medical emergency reported.', confidence: 85 },
    resourcePlan: { resources: [{ name: 'Ambulances', qty: 2 }], etaMinutes: 8, rulesVersion: 1 },
    duplicateSuggestion: { candidateId: '650000000000000000000202', score: 0.85, status: 'open' },
    escalated: false,
    idempotencyKey: '11111111-1111-4111-8111-111111111111',
    timeline: [{ eventType: 'created', toStatus: 'reported', actor: '650000000000000000000001', actorRole: 'citizen', reason: 'Internal reason', at: new Date() }],
    createdAt: new Date(),
    updatedAt: new Date(),
  };

  it('UT-PRES-01: public incident projection excludes PII, title, description, notes, and rounds coordinates to 3 decimals', () => {
    const pub = presentIncident('public', sampleIncident);
    expect(Object.keys(pub).sort()).toEqual([
      'approxLocation',
      'category',
      'createdAt',
      'id',
      'revision',
      'severity',
      'status',
      'type',
      'updatedAt',
      'view',
    ]);
    expect(pub.approxLocation).toEqual({ lng: 72.834, lat: 19.002 });
    expect(pub.title).toBeUndefined();
    expect(pub.description).toBeUndefined();
    expect(pub.reporter).toBeUndefined();
    expect(pub.reporterLocation).toBeUndefined();
    expect(pub.idempotencyKey).toBeUndefined();
  });

  it('UT-PRES-02: owner incident projection excludes EOC notes, reporterLocation, and idempotencyKey', () => {
    const owner = presentIncident('owner', sampleIncident, { id: '650000000000000000000001', role: 'citizen' });
    expect(owner.title).toBe(sampleIncident.title);
    expect(owner.authorityStatus).toBe('confirmed');
    expect(owner.authorityVerification).toBeUndefined();
    expect(owner.reporterLocation).toBeUndefined();
    expect(owner.duplicateSuggestion).toBeUndefined();
    expect(owner.idempotencyKey).toBeUndefined();
  });

  it('UT-PRES-03: responder projection shows reporterContact only to assigned team', () => {
    const assigned = presentIncident('responder', sampleIncident, {
      id: '650000000000000000000003',
      role: 'rescue_team',
      verification: 'approved',
      accountStatus: 'active',
    });
    expect(assigned.reporterContact).toEqual({ name: 'Aarav', phone: '+91 98200 12345' });
    expect(assigned.allowedActions.length).toBeGreaterThan(0);

    const claimable = presentIncident(
      'responder',
      { ...sampleIncident, status: 'reported', assignedTeam: null },
      { id: '650000000000000000000099', role: 'rescue_team', verification: 'approved', accountStatus: 'active' }
    );
    expect(claimable.reporterContact).toBeUndefined();
  });

  it('UT-PRES-04: facility public projection hides contactPhone, managedBy, and capacity counts', () => {
    const fac = {
      _id: 'fac-1',
      type: 'shelter',
      name: 'BKC Shelter',
      location: { coordinates: [72.86, 19.06], address: 'BKC' },
      capacityTotal: 200,
      capacityUsed: 100,
      status: 'operational',
      statusMode: 'auto',
      revision: 2,
      contactPhone: '+91 99999 00000',
      managedBy: { _id: 'mgr-1', name: 'Manager' },
      resources: ['water'],
      updatedAt: new Date(),
    };
    const pub = presentFacility('public', fac);
    expect(pub.occupancyPercent).toBe(50);
    expect(pub.contactPhone).toBeUndefined();
    expect(pub.managedBy).toBeUndefined();
    expect(pub.capacityUsed).toBeUndefined();

    const eoc = presentFacility('eoc', fac);
    expect(eoc.contactPhone).toBe('+91 99999 00000');
    expect(eoc.managedBy).toEqual({ id: 'mgr-1', name: 'Manager' });
  });

  it('UT-PRES-05: user submission includes email and never includes password or fileId; alert public omits issuedBy', () => {
    const sub = presentUser('submission', {
      _id: 'u-1',
      name: 'Org',
      email: 'org@example.com',
      role: 'rescue_team',
      password: 'secret',
      verification: { status: 'pending', document: { fileId: 'secret-file', fileName: 'doc.png' } },
      createdAt: new Date(),
    });
    expect(sub.email).toBe('org@example.com');
    expect(sub.password).toBeUndefined();
    expect(sub.verification.document.fileId).toBeUndefined();

    const pubAlert = presentAlert('public', {
      _id: 'a-1',
      message: 'Flood alert',
      severity: 'critical',
      issuedBy: 'eoc-1',
      createdAt: new Date(),
    });
    expect(pubAlert.issuedBy).toBeUndefined();
  });
});
