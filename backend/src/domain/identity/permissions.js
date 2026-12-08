const { OPEN_STATUSES } = require('../incident/incident.constants');
const {
  AUTHORITY,
  ORG_ROLES,
  FACILITY_STAFF,
  VOTE_ELIGIBLE_ROLES,
  isAuthority,
  isVerifiedOrg,
} = require('./roles');
const { DomainError } = require('../../shared/errors');

const ANONYMOUS = Object.freeze({ anonymous: true, role: 'anonymous', verification: 'not_required', accountStatus: 'active' });

function idOf(val) {
  if (!val) return null;
  if (typeof val === 'object' && val._id) return String(val._id);
  return String(val);
}

function isAuthenticatedActive(actor) {
  return Boolean(actor && !actor.anonymous && actor.id && actor.accountStatus === 'active');
}

function incidentViewFor(actor, incident, ctx = {}) {
  if (!incident || !isAuthenticatedActive(actor)) return null;
  if (isAuthority(actor)) return 'eoc';
  if (idOf(incident.reportedBy) === String(actor.id)) return 'owner';

  if (actor.role === 'rescue_team' && isVerifiedOrg(actor)) {
    if (idOf(incident.assignedTeam) === String(actor.id)) return 'responder';
    if (['reported', 'acknowledged'].includes(incident.status) && !incident.assignedTeam && !incident.duplicateOf) {
      return 'responder';
    }
    if (ctx.handover) return 'responder';
  }

  if (OPEN_STATUSES.includes(incident.status) && !incident.duplicateOf) {
    return 'public';
  }

  return null;
}

function checkPermission(actor, action, resource = null, ctx = {}) {
  // Public actions
  if (action === 'facility.listPublic' || action === 'alert.listActive') {
    return { allowed: true };
  }

  if (!actor || actor.anonymous || !actor.id) {
    return { allowed: false, code: 'AUTHENTICATION_REQUIRED', message: 'Authentication required' };
  }
  if (actor.accountStatus !== 'active') {
    return { allowed: false, code: 'ACCOUNT_SUSPENDED', message: 'Account is suspended' };
  }

  switch (action) {
    case 'incident.create':
    case 'incident.listScope:mine':
    case 'ai.classify':
    case 'assistant.use':
    case 'session.manageOwn':
    case 'facility.list':
    case 'upload.create:incident_photo':
      return { allowed: true };

    case 'incident.listScope:nearby':
      if (['citizen', 'volunteer', 'ngo', 'hospital', 'shelter', 'rescue_team'].includes(actor.role)) {
        return { allowed: true };
      }
      return { allowed: false, code: 'FORBIDDEN_ACTION', message: 'Role cannot access nearby citizen scope' };

    case 'incident.listScope:assigned':
    case 'incident.listScope:claimable':
    case 'incident.listScope:handover':
      if (actor.role !== 'rescue_team') {
        return { allowed: false, code: 'FORBIDDEN_ACTION', message: 'Rescue team role required' };
      }
      if (!isVerifiedOrg(actor)) {
        return { allowed: false, code: 'ORGANISATION_NOT_VERIFIED', message: 'Organisation verification must be approved' };
      }
      return { allowed: true };

    case 'incident.claim':
      if (actor.role !== 'rescue_team') {
        return { allowed: false, code: 'FORBIDDEN_ACTION', message: 'Rescue team role required' };
      }
      if (!isVerifiedOrg(actor)) {
        return { allowed: false, code: 'ORGANISATION_NOT_VERIFIED', message: 'Organisation verification must be approved' };
      }
      if (ctx.rescueSelfClaim === false) {
        return { allowed: false, code: 'FORBIDDEN_ACTION', message: 'Rescue self-claim is disabled' };
      }
      return { allowed: true };

    case 'incident.listScope:all':
    case 'incident.readSummary':
    case 'incident.assign':
    case 'incident.authorityReject':
    case 'incident.overrideSeverity':
    case 'incident.overrideCategory':
    case 'incident.merge':
    case 'team.list':
    case 'verification.review':
    case 'alert.create':
    case 'alert.dismiss':
      if (isAuthority(actor)) return { allowed: true };
      return { allowed: false, code: 'FORBIDDEN_ACTION', message: 'EOC or admin authority required' };

    case 'incident.read':
      if (!resource) return { allowed: true };
      return incidentViewFor(actor, resource, ctx)
        ? { allowed: true }
        : { allowed: false, code: 'FORBIDDEN_ACTION', message: 'Incident not visible to caller' };

    case 'incident.transition':
      if (isAuthority(actor)) return { allowed: true };
      if (actor.role === 'rescue_team') {
        if (!isVerifiedOrg(actor)) {
          return { allowed: false, code: 'ORGANISATION_NOT_VERIFIED', message: 'Organisation verification must be approved' };
        }
        if (resource && idOf(resource.assignedTeam) !== String(actor.id)) {
          return { allowed: false, code: 'NOT_ASSIGNED_TEAM', message: 'Only the assigned rescue team can perform this transition' };
        }
        return { allowed: true };
      }
      return { allowed: false, code: 'FORBIDDEN_ACTION', message: 'Not authorised to transition incident' };

    case 'incident.authorityConfirm':
      if (isAuthority(actor)) return { allowed: true };
      if (actor.role === 'rescue_team') {
        if (!isVerifiedOrg(actor)) {
          return { allowed: false, code: 'ORGANISATION_NOT_VERIFIED', message: 'Organisation verification must be approved' };
        }
        if (resource && idOf(resource.assignedTeam) !== String(actor.id)) {
          return { allowed: false, code: 'NOT_ASSIGNED_TEAM', message: 'Only the assigned rescue team can confirm on scene' };
        }
        return { allowed: true };
      }
      return { allowed: false, code: 'FORBIDDEN_ACTION', message: 'Not authorised to confirm incident' };

    case 'incident.vote':
      if (!VOTE_ELIGIBLE_ROLES.includes(actor.role)) {
        return { allowed: false, code: 'VOTE_ROLE_NOT_ALLOWED', message: 'Your role cannot cast crowd votes' };
      }
      if (ORG_ROLES.includes(actor.role) && !isVerifiedOrg(actor)) {
        return { allowed: false, code: 'ORGANISATION_NOT_VERIFIED', message: 'Organisation verification must be approved to vote' };
      }
      if (resource && idOf(resource.reportedBy) === String(actor.id)) {
        return { allowed: false, code: 'CANNOT_VOTE_OWN_REPORT', message: 'Cannot vote on your own report' };
      }
      return { allowed: true };

    case 'facility.readOwn':
      if (FACILITY_STAFF.includes(actor.role)) return { allowed: true };
      return { allowed: false, code: 'FORBIDDEN_ACTION', message: 'Facility staff role required' };

    case 'facility.create':
      if (isAuthority(actor)) return { allowed: true };
      if (FACILITY_STAFF.includes(actor.role)) {
        return isVerifiedOrg(actor)
          ? { allowed: true }
          : { allowed: false, code: 'ORGANISATION_NOT_VERIFIED', message: 'Organisation verification must be approved' };
      }
      return { allowed: false, code: 'FORBIDDEN_ACTION', message: 'Not authorised to create facility' };

    case 'facility.update':
    case 'facility.updateOccupancy':
      if (isAuthority(actor)) return { allowed: true };
      if (FACILITY_STAFF.includes(actor.role)) {
        if (!isVerifiedOrg(actor)) {
          return { allowed: false, code: 'ORGANISATION_NOT_VERIFIED', message: 'Organisation verification must be approved' };
        }
        if (resource && idOf(resource.managedBy) !== String(actor.id)) {
          return { allowed: false, code: 'FORBIDDEN_ACTION', message: 'You can only manage your own facility' };
        }
        return { allowed: true };
      }
      return { allowed: false, code: 'FORBIDDEN_ACTION', message: 'Not authorised to update facility' };

    case 'verification.submit':
      if (!ORG_ROLES.includes(actor.role)) {
        return { allowed: false, code: 'FORBIDDEN_ACTION', message: 'Only organisation roles submit verification documents' };
      }
      if (!['not_submitted', 'rejected'].includes(actor.verification)) {
        return { allowed: false, code: 'FORBIDDEN_ACTION', message: 'Verification cannot be submitted in current state' };
      }
      return { allowed: true };

    case 'upload.create:verification_document':
      if (ORG_ROLES.includes(actor.role)) return { allowed: true };
      return { allowed: false, code: 'FORBIDDEN_ACTION', message: 'Only organisation roles can upload verification documents' };

    case 'file.read':
      if (isAuthority(actor)) return { allowed: true };
      if (!resource) return { allowed: false, code: 'FORBIDDEN_ACTION', message: 'Missing file metadata' };
      if (idOf(resource.owner) === String(actor.id)) return { allowed: true };
      if (resource.purpose === 'incident_photo' && ctx.assignedToActor === true) return { allowed: true };
      return { allowed: false, code: 'FORBIDDEN_ACTION', message: 'Not authorised to read file' };

    default:
      return { allowed: false, code: 'FORBIDDEN_ACTION', message: `Unknown permission action: ${action}` };
  }
}

function can(actor, action, resource = null, ctx = {}) {
  return checkPermission(actor, action, resource, ctx).allowed;
}

function assertCan(actor, action, resource = null, ctx = {}) {
  const res = checkPermission(actor, action, resource, ctx);
  if (!res.allowed) {
    throw new DomainError(res.code, res.message, { kind: 'forbidden' });
  }
}

const ALL_ACTIONS = Object.freeze([
  'incident.create',
  'incident.listScope:mine',
  'incident.listScope:nearby',
  'incident.listScope:assigned',
  'incident.listScope:claimable',
  'incident.listScope:handover',
  'incident.listScope:all',
  'incident.readSummary',
  'incident.claim',
  'incident.assign',
  'incident.authorityReject',
  'incident.overrideSeverity',
  'incident.overrideCategory',
  'incident.merge',
  'facility.listPublic',
  'facility.list',
  'facility.readOwn',
  'facility.create',
  'team.list',
  'verification.submit',
  'verification.review',
  'upload.create:verification_document',
  'upload.create:incident_photo',
  'alert.listActive',
  'alert.create',
  'alert.dismiss',
  'ai.classify',
  'assistant.use',
  'session.manageOwn',
]);

function permissionsForActor(actor) {
  if (!isAuthenticatedActive(actor)) return [];
  return ALL_ACTIONS.filter((action) => can(actor, action));
}

module.exports = {
  ANONYMOUS,
  can,
  assertCan,
  checkPermission,
  incidentViewFor,
  permissionsForActor,
  ALL_ACTIONS,
  AUTHORITY,
};
