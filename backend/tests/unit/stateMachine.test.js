import { describe, it, expect } from 'vitest';
const {
  TRANSITIONS,
  canTransition,
  assertTransitionAllowed,
  getAllowedTransitions,
} = require('../../src/domain/incident/stateMachine');
const { STATUSES } = require('../../src/domain/incident/incident.constants');
const { ROLES } = require('../../src/domain/identity/roles');

describe('Incident State Machine (UT-SM-01..14)', () => {
  const actorFor = (role, id = 'team-1', verification = 'approved') => ({
    id,
    role,
    verification,
    accountStatus: 'active',
  });

  it('UT-SM-01: enforces exact transition table across all 7x7 statuses x 8 roles x assigned/unassigned', () => {
    let checked = 0;
    for (const from of STATUSES) {
      for (const to of STATUSES) {
        for (const role of ROLES) {
          for (const isAssigned of [true, false]) {
            checked += 1;
            const incident = {
              status: from,
              assignedTeam: isAssigned ? 'team-1' : null,
            };
            const actor = actorFor(role, isAssigned ? 'team-1' : 'team-2');
            const params = {
              reason: 'Valid operational reason for transition',
              resolution: { code: 'assisted', note: 'Completed rescue' },
            };

            const res = canTransition(incident, actor, to, 'transition', params);
            const expectedRow = TRANSITIONS.find(
              (t) =>
                t.command === 'transition' &&
                t.from.includes(from) &&
                t.to === to &&
                t.roles.includes(role) &&
                (!t.requiresAssignedActor || ['eoc', 'admin'].includes(role) || isAssigned)
            );

            if (from === to) {
              expect(res.allowed).toBe(false);
              expect(res.error.code).toBe('NO_OP_TRANSITION');
            } else if (expectedRow) {
              expect(res.allowed).toBe(true);
            } else {
              expect(res.allowed).toBe(false);
            }
          }
        }
      }
    }
    expect(checked).toBe(7 * 7 * 8 * 2);
  });

  it('UT-SM-02: rejects self-transitions with NO_OP_TRANSITION', () => {
    const inc = { status: 'reported', assignedTeam: null };
    const res = canTransition(inc, actorFor('eoc'), 'reported', 'transition');
    expect(res.allowed).toBe(false);
    expect(res.error.code).toBe('NO_OP_TRANSITION');
  });

  it('UT-SM-03: requires reason for T9 reject, T10 merge, T11/T13 reopen, T12 restore, T14 unmerge', () => {
    const eoc = actorFor('eoc');
    expect(() => assertTransitionAllowed({ status: 'reported' }, eoc, 'rejected', 'transition', {})).toThrow(/reason/i);
    expect(() => assertTransitionAllowed({ status: 'resolved' }, eoc, 'acknowledged', 'transition', { reason: 'no' })).toThrow(/reason/i);
    expect(() => assertTransitionAllowed({ status: 'rejected' }, eoc, 'reported', 'transition', {})).toThrow(/reason/i);
    expect(() => assertTransitionAllowed({ status: 'merged' }, eoc, 'reported', 'unmerge', {})).toThrow(/reason/i);
  });

  it('UT-SM-04: requires resolution and note for other/false_alarm on T7/T8', () => {
    const team = actorFor('rescue_team', 'team-1');
    const inc = { status: 'in_progress', assignedTeam: 'team-1' };
    expect(() => assertTransitionAllowed(inc, team, 'resolved', 'transition', {})).toThrow(/resolution/i);
    expect(() =>
      assertTransitionAllowed(inc, team, 'resolved', 'transition', { resolution: { code: 'false_alarm', note: 'no' } })
    ).toThrow(/resolution/i);
    const rule = assertTransitionAllowed(inc, team, 'resolved', 'transition', {
      resolution: { code: 'false_alarm', note: 'Nothing found at site' },
    });
    expect(rule.id).toBe('T7');
  });

  it('UT-SM-05: blocks unapproved rescue team or non-assigned team', () => {
    const unverified = actorFor('rescue_team', 'team-1', 'pending');
    const inc = { status: 'dispatched', assignedTeam: 'team-1' };
    expect(() => assertTransitionAllowed(inc, unverified, 'in_progress', 'transition')).toThrow(/verification/i);

    const otherTeam = actorFor('rescue_team', 'team-2', 'approved');
    expect(() => assertTransitionAllowed(inc, otherTeam, 'in_progress', 'transition')).toThrow(/assigned rescue team/i);
  });

  it('UT-SM-06: returns accurate getAllowedTransitions for UI ActionBar', () => {
    const eocActions = getAllowedTransitions({ status: 'reported', assignedTeam: null }, actorFor('eoc'));
    expect(eocActions.map((a) => a.id)).toEqual(expect.arrayContaining(['T1', 'T2', 'T9', 'T10']));
    expect(eocActions.map((a) => a.id)).not.toContain('T7');

    const citizenActions = getAllowedTransitions({ status: 'reported', assignedTeam: null }, actorFor('citizen'));
    expect(citizenActions).toEqual([]);
  });
});
