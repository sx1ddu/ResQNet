const { getAllowedTransitions } = require('../../domain/incident/stateMachine');
const { can } = require('../../domain/identity/permissions');

function round3(n) {
  return typeof n === 'number' && Number.isFinite(n) ? Math.round(n * 1000) / 1000 : null;
}

function idOf(v) {
  if (!v) return null;
  return typeof v === 'object' && v._id ? String(v._id) : String(v);
}

function teamDisplayName(team) {
  if (!team || typeof team !== 'object') return null;
  return team.organizationName || team.name || null;
}

function formatLocation(loc, { includeSource = false } = {}) {
  if (!loc) return null;
  const coords = loc.coordinates || [];
  const out = {
    lng: coords[0] ?? null,
    lat: coords[1] ?? null,
    address: loc.address || '',
  };
  if (includeSource) {
    out.source = loc.source || 'legacy';
    if (loc.accuracyMeters !== undefined) out.accuracyMeters = loc.accuracyMeters;
  }
  return out;
}

function formatAttachments(attachments = []) {
  return (attachments || []).map((a) => ({
    fileId: String(a.fileId),
    kind: a.kind || 'photo',
    mimeType: a.mimeType,
    sizeBytes: a.sizeBytes,
    uploadedAt: a.uploadedAt,
  }));
}

function computeAllowedActions(incident, actor) {
  if (!actor || actor.anonymous) return [];
  const transitions = getAllowedTransitions(incident, actor);
  const actions = transitions.map((t) => ({
    action: t.command === 'transition' ? `transition:${t.to}` : t.command,
    command: t.command,
    to: t.to,
    requiresReason: t.requiresReason,
    requiresResolution: t.requiresResolution,
  }));

  if (can(actor, 'incident.authorityConfirm', incident) && !['merged', 'rejected'].includes(incident.status)) {
    if (!(actor.role === 'rescue_team' && !['dispatched', 'in_progress'].includes(incident.status))) {
      actions.push({ action: 'authorityConfirm', command: 'authority-decisions', decision: 'confirmed', requiresReason: false });
    }
  }
  if (can(actor, 'incident.authorityReject', incident) && ['reported', 'acknowledged'].includes(incident.status)) {
    actions.push({ action: 'authorityReject', command: 'authority-decisions', decision: 'rejected', requiresReason: true });
  }
  if (can(actor, 'incident.overrideSeverity', incident)) {
    actions.push({ action: 'overrideSeverity', command: 'severity-override', requiresReason: true });
  }
  if (can(actor, 'incident.overrideCategory', incident)) {
    actions.push({ action: 'overrideCategory', command: 'category-override', requiresReason: true });
  }
  if (can(actor, 'incident.merge', incident) && incident.duplicateSuggestion?.status === 'open') {
    actions.push({ action: 'dismissDuplicate', command: 'duplicate-suggestion/dismiss', requiresReason: true });
  }

  return actions;
}

function presentIncident(view, incident, actor = null, { linkedReportCount } = {}) {
  if (!incident || !view) return null;
  const base = {
    // `view` is the OpenAPI discriminator of IncidentView (public | owner | responder | eoc).
    view,
    id: String(incident._id || incident.id),
    type: incident.type,
    category: incident.category,
    severity: incident.severity,
    status: incident.status,
    revision: incident.revision ?? 0,
    createdAt: incident.createdAt,
    updatedAt: incident.updatedAt,
  };

  if (view === 'public') {
    const coords = incident.location?.coordinates || [];
    return {
      ...base,
      approxLocation: {
        lng: round3(coords[0]),
        lat: round3(coords[1]),
      },
    };
  }

  if (view === 'owner') {
    return {
      ...base,
      title: incident.title,
      description: incident.description,
      reportedSeverity: incident.severityAssessment?.reported || null,
      location: formatLocation(incident.location),
      assignedTeamName: teamDisplayName(incident.assignedTeam),
      trustState: incident.verification?.trustState || 'unverified',
      crowdSummary: {
        confirmCount: incident.crowdSummary?.confirmCount || 0,
        disputeCount: incident.crowdSummary?.disputeCount || 0,
      },
      authorityStatus: incident.authorityVerification?.status || 'pending',
      duplicateOf: idOf(incident.duplicateOf),
      resolutionCode: incident.resolution?.code || null,
      timeline: (incident.timeline || [])
        .filter((t) => ['created', 'status_changed', 'assigned', 'claimed', 'reopened', 'restored', 'merged', 'unmerged'].includes(t.eventType))
        .map((t) => ({
          eventType: t.eventType,
          fromStatus: t.fromStatus || null,
          toStatus: t.toStatus || null,
          at: t.at,
        })),
      attachments: formatAttachments(incident.attachments),
    };
  }

  if (view === 'responder') {
    const isAssigned = actor && idOf(incident.assignedTeam) === String(actor.id);
    const out = {
      ...base,
      title: incident.title,
      description: incident.description,
      location: formatLocation(incident.location),
      categoryAssessment: incident.categoryAssessment
        ? {
            reported: incident.categoryAssessment.reported || null,
            suggested: incident.categoryAssessment.suggested || null,
            override: incident.categoryAssessment.override?.value || null,
          }
        : null,
      severityAssessment: incident.severityAssessment
        ? {
            reported: incident.severityAssessment.reported || null,
            sosFloor: incident.severityAssessment.sosFloor || null,
            suggested: incident.severityAssessment.suggested || null,
            source: incident.severityAssessment.source || 'default',
          }
        : null,
      assignment: incident.assignment
        ? {
            method: incident.assignment.method,
            assignedAt: incident.assignment.assignedAt,
          }
        : null,
      assignedTeamName: teamDisplayName(incident.assignedTeam),
      trustState: incident.verification?.trustState || 'unverified',
      trustScore: incident.verification?.trustScore ?? 50,
      authorityStatus: incident.authorityVerification?.status || 'pending',
      escalated: Boolean(incident.escalated),
      aiAnalysis: {
        status: incident.aiAnalysis?.status || 'skipped',
        summary: incident.aiAnalysis?.summary || '',
      },
      resourcePlan: incident.resourcePlan || null,
      allowedActions: computeAllowedActions(incident, actor),
    };

    if (isAssigned) {
      out.reporterContact =
        incident.reportedBy && typeof incident.reportedBy === 'object'
          ? { name: incident.reportedBy.name || '', phone: incident.reportedBy.phone || '' }
          : null;
      out.duplicateOf = idOf(incident.duplicateOf);
      out.resolution = incident.resolution || null;
      out.attachments = formatAttachments(incident.attachments);
      out.timeline = (incident.timeline || []).map((t) => ({
        eventType: t.eventType,
        fromStatus: t.fromStatus || null,
        toStatus: t.toStatus || null,
        actorRole: t.actorRole || 'system',
        reason: t.reason || null,
        data: t.data,
        at: t.at,
      }));
    }

    return out;
  }

  // EOC view
  return {
    ...base,
    title: incident.title,
    description: incident.description,
    location: formatLocation(incident.location, { includeSource: true }),
    categoryAssessment: incident.categoryAssessment || null,
    severityAssessment: incident.severityAssessment || null,
    reporter:
      incident.reportedBy && typeof incident.reportedBy === 'object'
        ? {
            id: String(incident.reportedBy._id),
            name: incident.reportedBy.name,
            phone: incident.reportedBy.phone || '',
            role: incident.reportedBy.role,
          }
        : { id: idOf(incident.reportedBy) },
    assignedTeam: incident.assignedTeam
      ? {
          id: idOf(incident.assignedTeam),
          name: teamDisplayName(incident.assignedTeam),
        }
      : null,
    assignment: incident.assignment || null,
    verification: incident.verification || null,
    crowdSummary: incident.crowdSummary || null,
    authorityVerification: incident.authorityVerification || null,
    escalated: Boolean(incident.escalated),
    aiAnalysis: incident.aiAnalysis || null,
    resourcePlan: incident.resourcePlan || null,
    duplicateSuggestion: incident.duplicateSuggestion || null,
    duplicateOf: idOf(incident.duplicateOf),
    linkedReportCount: linkedReportCount ?? undefined,
    resolution: incident.resolution || null,
    attachments: formatAttachments(incident.attachments),
    timeline: (incident.timeline || []).map((t) => ({
      eventType: t.eventType,
      fromStatus: t.fromStatus || null,
      toStatus: t.toStatus || null,
      actor: idOf(t.actor),
      actorRole: t.actorRole || 'system',
      reason: t.reason || null,
      data: t.data,
      at: t.at,
    })),
    allowedActions: computeAllowedActions(incident, actor),
    isDemoData: Boolean(incident.isDemoData),
  };
}

module.exports = { presentIncident, computeAllowedActions, round3 };
