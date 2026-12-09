import { describe, it, expect } from 'vitest';
const fs = require('fs');
const path = require('path');
const yaml = require('js-yaml');
const Ajv2020 = require('ajv/dist/2020');
const addFormats = require('ajv-formats');
const { presentIncident } = require('../../src/http/presenters/incidentPresenter');
const { presentFacility } = require('../../src/http/presenters/facilityPresenter');
const { presentAlert } = require('../../src/http/presenters/alertPresenter');
const { presentUser } = require('../../src/http/presenters/userPresenter');

// QA-REG: the OpenAPI document must describe what the presenters actually return.
// Presenter output is serialised through JSON first, exactly as Express sends it.
const spec = yaml.load(fs.readFileSync(path.resolve(__dirname, '../../../docs/api/openapi.yaml'), 'utf8'));

function validatorFor(name) {
  const ajv = new Ajv2020({ strict: false, allErrors: true });
  addFormats(ajv);
  const root = { $id: 'openapi', components: spec.components };
  ajv.addSchema(root);
  return ajv.compile({ $ref: `openapi#/components/schemas/${name}` });
}

function check(name, value) {
  const validate = validatorFor(name);
  const json = JSON.parse(JSON.stringify(value));
  const ok = validate(json);
  return { ok, errors: (validate.errors || []).map((e) => `${e.instancePath} ${e.message} ${JSON.stringify(e.params)}`) };
}

const now = new Date('2026-12-01T10:00:00Z');
const incident = {
  _id: '650000000000000000000201',
  type: 'sos',
  title: 'Flooded basement',
  description: 'Water entering the basement, two people stranded.',
  category: 'flood',
  categoryAssessment: { reported: 'flood', suggested: 'flood', override: null },
  severity: 'high',
  severityAssessment: { reported: null, sosFloor: 'high', suggested: 'medium', suggestedBy: 'rules', override: null, source: 'sos_floor' },
  status: 'dispatched',
  revision: 3,
  location: { type: 'Point', coordinates: [72.8339, 19.0016], address: 'Hindmata', source: 'pin', accuracyMeters: 15 },
  reporterLocation: { coordinates: [72.834, 19.002], accuracyMeters: 10, capturedAt: now },
  reportedBy: { _id: '650000000000000000000001', name: 'Aarav', phone: '+91 98200 12345', role: 'citizen' },
  assignedTeam: { _id: '650000000000000000000003', name: 'Rescue Team', organizationName: 'NDRF Unit 4' },
  assignment: { method: 'claim', assignedBy: '650000000000000000000003', assignedAt: now, previousTeam: null },
  authorityVerification: { status: 'confirmed', decidedBy: '650000000000000000000009', decidedByRole: 'eoc', decidedAt: now, note: 'ok' },
  verification: {
    modelVersion: 2,
    signals: { proximity: 1, proximityMeters: 30, reputation: 0.5, crowd: 0.5, authority: 1, classifier: 0.6 },
    trustScore: 84,
    trustState: 'highly_trusted',
    computedAt: now,
  },
  crowdSummary: { confirmCount: 4, disputeCount: 0, confirmVoters: 4, disputeVoters: 0, wilsonConfirmLB: 0.51, wilsonDisputeLB: 0, updatedAt: now },
  aiAnalysis: { status: 'completed', provider: 'rules', model: 'rules-v4', summary: 'Flood reported.', suggestedSeverity: 'medium', suggestedCategory: 'flood', confidence: 65, generatedAt: now, errorCode: null, attempts: 0, latencyMs: null },
  resourcePlan: { resources: [{ name: 'Boats', qty: 2 }], etaMinutes: 8, basis: { category: 'flood', severity: 'high' }, rulesVersion: 1 },
  duplicateSuggestion: { candidateId: '650000000000000000000202', score: 0.85, components: { text: 0.7, distance: 0.9, time: 0.9 }, status: 'open', suggestedAt: now },
  duplicateOf: null,
  escalated: false,
  attachments: [{ fileId: '650000000000000000000301', kind: 'photo', mimeType: 'image/png', sizeBytes: 1200, uploadedAt: now }],
  resolution: null,
  timeline: [
    { eventType: 'created', fromStatus: null, toStatus: 'reported', actor: '650000000000000000000001', actorRole: 'citizen', reason: null, at: now },
    { eventType: 'claimed', fromStatus: 'reported', toStatus: 'dispatched', actor: '650000000000000000000003', actorRole: 'rescue_team', reason: null, data: { x: 1 }, at: now },
  ],
  isDemoData: false,
  createdAt: now,
  updatedAt: now,
};

const eoc = { id: '650000000000000000000009', role: 'eoc', accountStatus: 'active', verification: 'not_required' };
const team = { id: '650000000000000000000003', role: 'rescue_team', accountStatus: 'active', verification: 'approved' };
const citizen = { id: '650000000000000000000001', role: 'citizen', accountStatus: 'active', verification: 'not_required' };

describe('Presenter output conforms to docs/api/openapi.yaml (QA-REG contract)', () => {
  it.each([
    ['IncidentPublic', () => ({ ...presentIncident('public', incident, citizen), myVote: 'confirm', canVote: true, crowdSummary: { confirmCount: 1, disputeCount: 0 } })],
    ['IncidentOwner', () => presentIncident('owner', incident, citizen)],
    ['IncidentResponder', () => ({ ...presentIncident('responder', incident, team), myVote: null, canVote: false, crowdSummary: { confirmCount: 1, disputeCount: 0 } })],
    ['IncidentEoc', () => presentIncident('eoc', incident, eoc, { linkedReportCount: 0 })],
  ])('%s', (name, build) => {
    const res = check(name, build());
    expect(res.errors).toEqual([]);
  });

  it('FacilityPublic / FacilityView', () => {
    const fac = {
      _id: '650000000000000000000401', type: 'shelter', name: 'School Shelter', location: { type: 'Point', coordinates: [72.8, 19.0], address: 'X' },
      capacityTotal: 100, capacityUsed: 40, status: 'operational', statusMode: 'auto', resources: ['water'], contactPhone: '123', revision: 2,
      managedBy: { _id: '650000000000000000000005', name: 'Mgr', organizationName: 'Org' }, updatedAt: now,
    };
    expect(check('FacilityPublic', presentFacility('public', fac)).errors).toEqual([]);
    expect(check('FacilityView', presentFacility('staff', fac)).errors).toEqual([]);
    expect(check('FacilityView', presentFacility('eoc', fac)).errors).toEqual([]);
  });

  it('Alert / AlertEoc / Me', () => {
    const alert = { _id: '650000000000000000000501', message: 'Evacuate low areas', severity: 'critical', active: true, issuedBy: '650000000000000000000009', createdAt: now, expiresAt: now };
    expect(check('Alert', presentAlert('public', alert)).errors).toEqual([]);
    expect(check('AlertEoc', presentAlert('eoc', alert)).errors).toEqual([]);
    const user = { _id: '650000000000000000000001', name: 'Aarav', email: 'a@example.com', role: 'citizen', accountStatus: 'active', verification: { status: 'not_required', history: [] }, organizationName: '', phone: '', createdAt: now };
    expect(check('Me', presentUser('me', user)).errors).toEqual([]);
  });
});
