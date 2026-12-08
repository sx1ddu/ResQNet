const { IncidentDomainError } = require('./incidentErrors');
const { AUTHORITY } = require('../identity/roles');
const { RESOLUTION_CODES } = require('./incident.constants');

function hasReason(params) {
  return typeof params?.reason === 'string' && params.reason.trim().length >= 5 && params.reason.trim().length <= 500;
}

function hasValidResolution(params) {
  const res = params?.resolution;
  if (!res || !RESOLUTION_CODES.includes(res.code)) return false;
  if (['other', 'false_alarm'].includes(res.code)) {
    return typeof res.note === 'string' && res.note.trim().length >= 5;
  }
  return true;
}

const TRANSITIONS = Object.freeze([
  {
    id: 'T1',
    from: ['reported'],
    to: 'acknowledged',
    command: 'transition',
    roles: [...AUTHORITY],
    requiresAssignedActor: false,
    requiresReason: false,
    requiresResolution: false,
    eventType: 'status_changed',
  },
  {
    id: 'T2',
    from: ['reported', 'acknowledged'],
    to: 'dispatched',
    command: 'assign',
    roles: [...AUTHORITY],
    requiresAssignedActor: false,
    requiresReason: false,
    requiresResolution: false,
    eventType: 'assigned',
  },
  {
    id: 'T3',
    from: ['reported', 'acknowledged'],
    to: 'dispatched',
    command: 'claim',
    roles: ['rescue_team'],
    requiresVerifiedOrg: true,
    requiresAssignedActor: false,
    requiresUnassigned: true,
    requiresReason: false,
    requiresResolution: false,
    eventType: 'claimed',
  },
  {
    id: 'T4',
    from: ['dispatched', 'in_progress'],
    to: 'dispatched',
    command: 'assign',
    roles: [...AUTHORITY],
    requiresAssignedActor: false,
    requiresReason: true,
    requiresResolution: false,
    eventType: 'reassigned',
  },
  {
    id: 'T5',
    from: ['dispatched'],
    to: 'acknowledged',
    command: 'unassign',
    roles: [...AUTHORITY],
    requiresAssignedActor: false,
    requiresReason: true,
    requiresResolution: false,
    eventType: 'unassigned',
  },
  {
    id: 'T6',
    from: ['dispatched'],
    to: 'in_progress',
    command: 'transition',
    roles: ['rescue_team', ...AUTHORITY],
    requiresVerifiedOrg: true,
    requiresAssignedActor: true,
    requiresReason: false,
    requiresResolution: false,
    eventType: 'status_changed',
  },
  {
    id: 'T7',
    from: ['in_progress'],
    to: 'resolved',
    command: 'transition',
    roles: ['rescue_team', ...AUTHORITY],
    requiresVerifiedOrg: true,
    requiresAssignedActor: true,
    requiresReason: false,
    requiresResolution: true,
    eventType: 'status_changed',
  },
  {
    id: 'T8',
    from: ['dispatched'],
    to: 'resolved',
    command: 'transition',
    roles: ['rescue_team', ...AUTHORITY],
    requiresVerifiedOrg: true,
    requiresAssignedActor: true,
    requiresReason: false,
    requiresResolution: true,
    eventType: 'status_changed',
  },
  {
    id: 'T9',
    from: ['reported', 'acknowledged'],
    to: 'rejected',
    command: 'transition',
    roles: [...AUTHORITY],
    requiresAssignedActor: false,
    requiresReason: true,
    requiresResolution: false,
    eventType: 'status_changed',
  },
  {
    id: 'T10',
    from: ['reported', 'acknowledged'],
    to: 'merged',
    command: 'merge',
    roles: [...AUTHORITY],
    requiresAssignedActor: false,
    requiresReason: true,
    requiresResolution: false,
    eventType: 'merged',
  },
  {
    id: 'T11',
    from: ['resolved'],
    to: 'in_progress',
    command: 'transition',
    roles: [...AUTHORITY],
    requiresAssignedActor: false,
    requiresReason: true,
    requiresResolution: false,
    eventType: 'reopened',
  },
  {
    id: 'T12',
    from: ['rejected'],
    to: 'reported',
    command: 'transition',
    roles: [...AUTHORITY],
    requiresAssignedActor: false,
    requiresReason: true,
    requiresResolution: false,
    eventType: 'restored',
  },
  {
    id: 'T13',
    from: ['resolved'],
    to: 'acknowledged',
    command: 'transition',
    roles: [...AUTHORITY],
    requiresAssignedActor: false,
    requiresReason: true,
    requiresResolution: false,
    eventType: 'reopened',
  },
  {
    id: 'T14',
    from: ['merged'],
    to: 'reported',
    command: 'unmerge',
    roles: [...AUTHORITY],
    requiresAssignedActor: false,
    requiresReason: true,
    requiresResolution: false,
    eventType: 'unmerged',
  },
]);

function idOf(v) {
  if (!v) return null;
  return typeof v === 'object' && v._id ? String(v._id) : String(v);
}

function canTransition(incident, actor, to, command = 'transition', params = {}) {
  if (!incident) {
    return { allowed: false, error: new IncidentDomainError('INCIDENT_NOT_FOUND', 'Incident not found', { kind: 'not_found' }) };
  }
  if (!actor || actor.anonymous || actor.accountStatus !== 'active') {
    return { allowed: false, error: new IncidentDomainError('FORBIDDEN_ACTION', 'Active authenticated user required', { kind: 'forbidden' }) };
  }

  // Self-transition check (except T4 reassign which keeps dispatched/in_progress)
  if (incident.status === to && command !== 'assign') {
    return {
      allowed: false,
      error: new IncidentDomainError('NO_OP_TRANSITION', `Incident is already in status ${to}`, { kind: 'conflict' }),
    };
  }

  const matchingRows = TRANSITIONS.filter(
    (t) => t.from.includes(incident.status) && t.to === to && t.command === command
  );

  // Special case: T4 reassign when incident is already in_progress keeps status in_progress
  const effectiveRows =
    matchingRows.length > 0
      ? matchingRows
      : command === 'assign' && incident.status === 'in_progress' && to === 'in_progress'
      ? TRANSITIONS.filter((t) => t.id === 'T4')
      : [];

  if (effectiveRows.length === 0) {
    return {
      allowed: false,
      error: new IncidentDomainError(
        'ILLEGAL_TRANSITION',
        `Transition from ${incident.status} to ${to} via ${command} is not allowed`,
        { kind: 'conflict', details: { from: incident.status, to, command } }
      ),
    };
  }

  const roleRow = effectiveRows.find((t) => t.roles.includes(actor.role));
  if (!roleRow) {
    return {
      allowed: false,
      error: new IncidentDomainError('FORBIDDEN_ACTION', `Role ${actor.role} cannot perform this transition`, { kind: 'forbidden' }),
    };
  }

  if (roleRow.requiresVerifiedOrg && !AUTHORITY.includes(actor.role) && actor.verification !== 'approved') {
    return {
      allowed: false,
      error: new IncidentDomainError('ORGANISATION_NOT_VERIFIED', 'Organisation verification must be approved', { kind: 'forbidden' }),
    };
  }

  if (roleRow.requiresAssignedActor && !AUTHORITY.includes(actor.role)) {
    if (idOf(incident.assignedTeam) !== String(actor.id)) {
      return {
        allowed: false,
        error: new IncidentDomainError('NOT_ASSIGNED_TEAM', 'Only the assigned rescue team may perform this transition', { kind: 'forbidden' }),
      };
    }
  }

  if (roleRow.requiresUnassigned && incident.assignedTeam != null) {
    return {
      allowed: false,
      error: new IncidentDomainError('ALREADY_ASSIGNED', 'Incident is already assigned to a team', { kind: 'conflict' }),
    };
  }

  if (roleRow.requiresReason && !hasReason(params)) {
    return {
      allowed: false,
      error: new IncidentDomainError('REASON_REQUIRED', 'A reason between 5 and 500 characters is required', { kind: 'validation' }),
    };
  }

  if (roleRow.requiresResolution && !hasValidResolution(params)) {
    return {
      allowed: false,
      error: new IncidentDomainError('RESOLUTION_REQUIRED', 'A valid resolution code (and note for other/false_alarm) is required', { kind: 'validation' }),
    };
  }

  return { allowed: true, rule: roleRow };
}

function assertTransitionAllowed(incident, actor, to, command = 'transition', params = {}) {
  const res = canTransition(incident, actor, to, command, params);
  if (!res.allowed) throw res.error;
  return res.rule;
}

function getAllowedTransitions(incident, actor) {
  if (!incident || !actor || actor.anonymous || actor.accountStatus !== 'active') return [];
  const allowed = [];
  for (const rule of TRANSITIONS) {
    if (!rule.from.includes(incident.status)) continue;
    if (!rule.roles.includes(actor.role)) continue;
    if (rule.requiresVerifiedOrg && !AUTHORITY.includes(actor.role) && actor.verification !== 'approved') continue;
    if (rule.requiresAssignedActor && !AUTHORITY.includes(actor.role) && idOf(incident.assignedTeam) !== String(actor.id)) continue;
    if (rule.requiresUnassigned && incident.assignedTeam != null) continue;
    if (rule.id === 'T4' && !incident.assignedTeam) continue;
    if (rule.id === 'T2' && incident.assignedTeam != null) continue;

    allowed.push({
      id: rule.id,
      to: rule.id === 'T4' && incident.status === 'in_progress' ? 'in_progress' : rule.to,
      command: rule.command,
      requiresReason: rule.requiresReason,
      requiresResolution: rule.requiresResolution,
    });
  }
  return allowed;
}

module.exports = {
  TRANSITIONS,
  canTransition,
  assertTransitionAllowed,
  getAllowedTransitions,
};
