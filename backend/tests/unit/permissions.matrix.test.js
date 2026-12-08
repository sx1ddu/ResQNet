import { describe, it, expect } from 'vitest';
const {
  ANONYMOUS,
  can,
  assertCan,
  incidentViewFor,
  permissionsForActor,
} = require('../../src/domain/identity/permissions');

describe('Permissions & Object-Level Visibility (UT-PERM-01..06)', () => {
  const citizen = { id: 'cit-1', role: 'citizen', verification: 'not_required', accountStatus: 'active' };
  const eoc = { id: 'eoc-1', role: 'eoc', verification: 'not_required', accountStatus: 'active' };
  const rescueApproved = { id: 'res-1', role: 'rescue_team', verification: 'approved', accountStatus: 'active' };
  const rescuePending = { id: 'res-2', role: 'rescue_team', verification: 'pending', accountStatus: 'active' };
  const hospitalApproved = { id: 'hos-1', role: 'hospital', verification: 'approved', accountStatus: 'active' };
  const suspended = { id: 'cit-2', role: 'citizen', verification: 'not_required', accountStatus: 'suspended' };

  it('UT-PERM-01: public vs authenticated baseline capabilities', () => {
    expect(can(ANONYMOUS, 'alert.listActive')).toBe(true);
    expect(can(ANONYMOUS, 'facility.listPublic')).toBe(true);
    expect(can(ANONYMOUS, 'incident.create')).toBe(false);
    expect(can(ANONYMOUS, 'incident.read', { status: 'reported' })).toBe(false);

    expect(can(citizen, 'incident.create')).toBe(true);
    expect(can(citizen, 'incident.listScope:mine')).toBe(true);
    expect(can(citizen, 'incident.listScope:nearby')).toBe(true);
    expect(can(citizen, 'incident.listScope:all')).toBe(false);
    expect(can(citizen, 'incident.assign')).toBe(false);
    expect(can(citizen, 'alert.create')).toBe(false);

    expect(can(eoc, 'incident.listScope:all')).toBe(true);
    expect(can(eoc, 'incident.assign')).toBe(true);
    expect(can(eoc, 'incident.merge')).toBe(true);
    expect(can(eoc, 'incident.vote')).toBe(false);
    expect(can(eoc, 'verification.review')).toBe(true);
  });

  it('UT-PERM-02: verified vs unverified organisation permissions', () => {
    expect(can(rescueApproved, 'incident.claim')).toBe(true);
    expect(can(rescueApproved, 'incident.listScope:claimable')).toBe(true);
    expect(can(rescuePending, 'incident.claim')).toBe(false);
    expect(can(rescuePending, 'incident.listScope:claimable')).toBe(false);
    expect(can(hospitalApproved, 'facility.create')).toBe(true);
    expect(can(hospitalApproved, 'incident.claim')).toBe(false);
  });

  it('UT-PERM-03: suspended users are denied all authenticated actions', () => {
    expect(can(suspended, 'incident.create')).toBe(false);
    expect(() => assertCan(suspended, 'incident.create')).toThrow(/suspended/i);
  });

  it('UT-PERM-04: incidentViewFor enforces owner, responder, public, and hidden views', () => {
    const openInc = { status: 'reported', reportedBy: 'cit-1', assignedTeam: null, duplicateOf: null };
    const resolvedOther = { status: 'resolved', reportedBy: 'cit-9', assignedTeam: null, duplicateOf: null };
    const mergedInc = { status: 'merged', reportedBy: 'cit-9', assignedTeam: null, duplicateOf: 'inc-1' };
    const assignedInc = { status: 'dispatched', reportedBy: 'cit-9', assignedTeam: 'res-1', duplicateOf: null };

    expect(incidentViewFor(ANONYMOUS, openInc)).toBeNull();
    expect(incidentViewFor(eoc, mergedInc)).toBe('eoc');
    expect(incidentViewFor(citizen, openInc)).toBe('owner');
    expect(incidentViewFor(citizen, { ...openInc, reportedBy: 'cit-9' })).toBe('public');
    expect(incidentViewFor(citizen, resolvedOther)).toBeNull();
    expect(incidentViewFor(citizen, mergedInc)).toBeNull();
    expect(incidentViewFor(rescueApproved, openInc)).toBe('responder');
    expect(incidentViewFor(rescueApproved, assignedInc)).toBe('responder');
    expect(incidentViewFor(rescuePending, openInc)).toBe('public');
  });

  it('UT-PERM-05: permissionsForActor returns display list for /auth/me', () => {
    const perms = permissionsForActor(eoc);
    expect(perms).toContain('incident.assign');
    expect(perms).toContain('alert.create');
    expect(perms).not.toContain('incident.claim');
  });
});
