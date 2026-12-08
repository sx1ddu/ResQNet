import { describe, it, expect } from 'vitest';
const { computeEffectiveSeverity, rank } = require('../../src/domain/incident/severityPolicy');
const { isEscalated, computeCategory } = require('../../src/domain/incident/incidentRules');
const { derive } = require('../../src/domain/incident/derive');

describe('Severity, Escalation and Derive (UT-SEV-*, UT-ESC-*)', () => {
  it('UT-SEV-01: defaults to medium when no inputs are provided', () => {
    expect(computeEffectiveSeverity({})).toEqual({
      severity: 'medium',
      source: 'default',
      sosFloor: null,
    });
  });

  it('UT-SEV-02: enforces SOS minimum floor of high and cannot be lowered by AI', () => {
    const res = computeEffectiveSeverity({
      type: 'sos',
      reported: 'low',
      suggested: 'low',
    });
    expect(res).toEqual({
      severity: 'high',
      source: 'sos_floor',
      sosFloor: 'high',
    });
    expect(rank(res.severity)).toBeGreaterThanOrEqual(rank('high'));
  });

  it('UT-SEV-03: classifier raises severity when higher, reporter wins ties', () => {
    expect(computeEffectiveSeverity({ reported: 'low', suggested: 'critical' })).toEqual({
      severity: 'critical',
      source: 'classifier',
      sosFloor: null,
    });
    expect(computeEffectiveSeverity({ reported: 'high', suggested: 'high' })).toEqual({
      severity: 'high',
      source: 'reporter',
      sosFloor: null,
    });
  });

  it('UT-SEV-04: EOC override wins in either direction even for SOS', () => {
    expect(
      computeEffectiveSeverity({
        type: 'sos',
        reported: 'critical',
        suggested: 'critical',
        override: { value: 'low' },
      })
    ).toEqual({
      severity: 'low',
      source: 'eoc',
      sosFloor: 'high',
    });
  });

  it('UT-ESC-01: escalation applies only to unassigned reported/acknowledged SOS or critical, not rejected', () => {
    expect(isEscalated({ status: 'reported', assignedTeam: null, severity: 'critical', type: 'incident_report' })).toBe(true);
    expect(isEscalated({ status: 'acknowledged', assignedTeam: null, severity: 'high', type: 'sos' })).toBe(true);
    expect(isEscalated({ status: 'dispatched', assignedTeam: 't1', severity: 'critical', type: 'sos' })).toBe(false);
    expect(isEscalated({ status: 'resolved', assignedTeam: null, severity: 'critical', type: 'sos' })).toBe(false);
    expect(
      isEscalated({
        status: 'reported',
        assignedTeam: null,
        severity: 'critical',
        type: 'sos',
        authorityVerification: { status: 'rejected' },
      })
    ).toBe(false);
  });

  it('UT-ESC-02: escalation ignores crowd trustState (Sybil resistance)', () => {
    const derived = derive({
      type: 'sos',
      status: 'reported',
      assignedTeam: null,
      severityAssessment: { reported: 'high', suggested: 'medium' },
      categoryAssessment: { reported: 'other', suggested: 'flood' },
      crowdSummary: { confirmCount: 0, disputeCount: 20, confirmVoters: 0, disputeVoters: 20 },
      authorityVerification: { status: 'pending' },
      aiAnalysis: { confidence: 50 },
    });
    expect(derived.verification.trustState).toBe('suspicious');
    expect(derived.escalated).toBe(true);
    expect(derived.category).toBe('flood');
  });

  it('computes category with override > non-other reported > suggested > other', () => {
    expect(computeCategory({ reported: 'other', suggested: 'fire' })).toBe('fire');
    expect(computeCategory({ reported: 'flood', suggested: 'fire' })).toBe('flood');
    expect(computeCategory({ override: { value: 'medical' }, reported: 'flood', suggested: 'fire' })).toBe('medical');
  });
});
