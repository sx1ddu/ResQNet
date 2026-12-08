const { CATEGORIES, OPEN_STATUSES } = require('./incident.constants');
const { IncidentDomainError } = require('./incidentErrors');
const { distanceMeters } = require('../../shared/geo');
const { VOTE_ELIGIBLE_ROLES, ORG_ROLES, isVerifiedOrg } = require('../identity/roles');

function computeCategory({ override = null, reported = null, suggested = null } = {}) {
  if (override && override.value && CATEGORIES.includes(override.value)) {
    return override.value;
  }
  if (reported && reported !== 'other' && CATEGORIES.includes(reported)) {
    return reported;
  }
  if (suggested && CATEGORIES.includes(suggested)) {
    return suggested;
  }
  return 'other';
}

function isEscalated(incident) {
  if (!incident) return false;
  if (!['reported', 'acknowledged'].includes(incident.status)) return false;
  if (incident.assignedTeam != null) return false;
  if (incident.authorityVerification?.status === 'rejected') return false;
  return incident.severity === 'critical' || incident.type === 'sos';
}

const VOTE_WINDOW_MS = 24 * 60 * 60 * 1000;
const ACCOUNT_MIN_AGE_MS = 24 * 60 * 60 * 1000;
const MAX_VOTE_DISTANCE_METERS = 10000;

function assertVoteEligible(actor, incident, voterLocation = null, now = new Date()) {
  if (!actor || actor.anonymous || actor.accountStatus !== 'active') {
    throw new IncidentDomainError('FORBIDDEN_ACTION', 'Active authenticated user required', { kind: 'forbidden' });
  }
  if (!VOTE_ELIGIBLE_ROLES.includes(actor.role)) {
    throw new IncidentDomainError('VOTE_ROLE_NOT_ALLOWED', 'Your role cannot cast crowd votes', { kind: 'forbidden' });
  }
  if (ORG_ROLES.includes(actor.role) && !isVerifiedOrg(actor)) {
    throw new IncidentDomainError('ORGANISATION_NOT_VERIFIED', 'Organisation verification must be approved to vote', { kind: 'forbidden' });
  }
  const reporterId = incident.reportedBy?._id ? String(incident.reportedBy._id) : String(incident.reportedBy);
  if (reporterId === String(actor.id)) {
    throw new IncidentDomainError('CANNOT_VOTE_OWN_REPORT', 'Cannot vote on your own report', { kind: 'forbidden' });
  }
  const createdAtMs = actor.createdAt ? new Date(actor.createdAt).getTime() : 0;
  if (!createdAtMs || now.getTime() - createdAtMs < ACCOUNT_MIN_AGE_MS) {
    throw new IncidentDomainError('ACCOUNT_TOO_NEW', 'Account must be at least 24 hours old to vote', { kind: 'forbidden' });
  }
  if (!OPEN_STATUSES.includes(incident.status)) {
    throw new IncidentDomainError('VOTING_CLOSED', 'Voting is closed for non-open incidents', { kind: 'conflict' });
  }
  const incCreatedMs = incident.createdAt ? new Date(incident.createdAt).getTime() : 0;
  if (incCreatedMs && now.getTime() - incCreatedMs > VOTE_WINDOW_MS) {
    throw new IncidentDomainError('VOTING_CLOSED', 'Voting window (24 hours) has closed', { kind: 'conflict' });
  }

  let weight = 0.5;
  let claimedDistanceMeters = null;
  if (voterLocation && Number.isFinite(voterLocation.lng) && Number.isFinite(voterLocation.lat)) {
    const incCoords = incident.location?.coordinates;
    if (Array.isArray(incCoords) && incCoords.length >= 2) {
      claimedDistanceMeters = Math.round(distanceMeters([voterLocation.lng, voterLocation.lat], incCoords));
      if (claimedDistanceMeters > MAX_VOTE_DISTANCE_METERS) {
        throw new IncidentDomainError('TOO_FAR_TO_VOTE', 'Voter location is more than 10 km from the incident', {
          kind: 'validation',
          details: { claimedDistanceMeters, maxMeters: MAX_VOTE_DISTANCE_METERS },
        });
      }
      weight = 1.0;
    }
  }

  return { weight, claimedDistanceMeters };
}

function assertMergeRules(source, target, hasLinkedReports = false) {
  if (!source) {
    throw new IncidentDomainError('INCIDENT_NOT_FOUND', 'Source incident not found', { kind: 'not_found' });
  }
  if (!target) {
    throw new IncidentDomainError('TARGET_NOT_FOUND', 'Target incident not found', { kind: 'not_found' });
  }
  if (String(source._id || source.id) === String(target._id || target.id)) {
    throw new IncidentDomainError('INVALID_MERGE_TARGET', 'Cannot merge an incident into itself', { kind: 'conflict' });
  }
  if (!['reported', 'acknowledged'].includes(source.status)) {
    throw new IncidentDomainError('ILLEGAL_TRANSITION', 'Only reported or acknowledged incidents can be merged', { kind: 'conflict' });
  }
  if (hasLinkedReports) {
    throw new IncidentDomainError('HAS_LINKED_REPORTS', 'Source incident already has other incidents merged into it', { kind: 'conflict' });
  }
  if (![...OPEN_STATUSES, 'resolved'].includes(target.status) || target.duplicateOf != null) {
    throw new IncidentDomainError('INVALID_MERGE_TARGET', 'Merge target must be an open or resolved primary incident', { kind: 'conflict' });
  }
}

module.exports = {
  computeCategory,
  isEscalated,
  assertVoteEligible,
  assertMergeRules,
  VOTE_WINDOW_MS,
  ACCOUNT_MIN_AGE_MS,
  MAX_VOTE_DISTANCE_METERS,
};
