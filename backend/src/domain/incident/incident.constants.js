const STATUSES = Object.freeze([
  'reported',
  'acknowledged',
  'dispatched',
  'in_progress',
  'resolved',
  'merged',
  'rejected',
]);

const OPEN_STATUSES = Object.freeze([
  'reported',
  'acknowledged',
  'dispatched',
  'in_progress',
]);

const LEVELS = Object.freeze(['low', 'medium', 'high', 'critical']);

const CATEGORIES = Object.freeze([
  'flood',
  'fire',
  'earthquake',
  'medical',
  'structural',
  'other',
]);

const INCIDENT_TYPES = Object.freeze(['sos', 'incident_report']);
const LEGACY_INCIDENT_TYPES = Object.freeze([
  'sos',
  'incident_report',
  'missing_person',
  'resource_request',
]);

const RESOLUTION_CODES = Object.freeze([
  'rescued',
  'assisted',
  'false_alarm',
  'duplicate',
  'no_action_needed',
  'other',
]);

const TIMELINE_EVENT_TYPES = Object.freeze([
  'created',
  'status_changed',
  'assigned',
  'reassigned',
  'unassigned',
  'claimed',
  'severity_overridden',
  'category_overridden',
  'authority_decision',
  'duplicate_suggested',
  'duplicate_dismissed',
  'merged',
  'unmerged',
  'linked_report',
  'reopened',
  'restored',
  'ai_enriched',
  'attachment_added',
]);

const SOS_MIN_SEVERITY = 'high';

module.exports = {
  STATUSES,
  OPEN_STATUSES,
  LEVELS,
  CATEGORIES,
  INCIDENT_TYPES,
  LEGACY_INCIDENT_TYPES,
  RESOLUTION_CODES,
  TIMELINE_EVENT_TYPES,
  SOS_MIN_SEVERITY,
};
