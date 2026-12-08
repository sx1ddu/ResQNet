const { assertCan, incidentViewFor } = require('../../domain/identity/permissions');
const { NotFoundError } = require('../../shared/errors');

function createIncidentQueryService({ repo, duplicateAdvisor = null }) {
  async function getForActor(actor, id) {
    const incident = await repo.findById(id);
    if (!incident) {
      throw new NotFoundError('INCIDENT_NOT_FOUND', 'Incident not found');
    }

    let handover = false;
    if (actor.role === 'rescue_team') {
      const oneHourAgo = Date.now() - 3600000;
      const inAssignment =
        String(incident.assignment?.previousTeam) === String(actor.id) &&
        incident.assignment?.assignedAt &&
        new Date(incident.assignment.assignedAt).getTime() >= oneHourAgo;
      const inTimeline = (incident.timeline || []).some(
        (t) =>
          t.eventType === 'unassigned' &&
          String(t.data?.previousTeamId) === String(actor.id) &&
          new Date(t.at).getTime() >= oneHourAgo
      );
      handover = Boolean(inAssignment || inTimeline);
    }

    const view = incidentViewFor(actor, incident, { handover });
    if (!view) {
      throw new NotFoundError('INCIDENT_NOT_FOUND', 'Incident not found');
    }

    const linkedReportCount = view === 'eoc' ? await repo.countLinkedReports(incident._id) : undefined;
    return { incident, view, handover, linkedReportCount };
  }

  async function listForActor(actor, { scope = 'mine', filters = {}, cursor = null, limit = 25 } = {}) {
    assertCan(actor, `incident.listScope:${scope}`);
    const page = await repo.listByScope(scope, actor, filters, { cursor, limit });
    return {
      ...page,
      scope,
    };
  }

  async function summaryForEoc(actor) {
    assertCan(actor, 'incident.readSummary');
    return repo.summaryForEoc();
  }

  async function duplicateCandidates(actor, id) {
    assertCan(actor, 'incident.merge');
    const incident = await repo.findById(id);
    if (!incident) {
      throw new NotFoundError('INCIDENT_NOT_FOUND', 'Incident not found');
    }
    return duplicateAdvisor ? duplicateAdvisor.candidates(incident, { limit: 10 }) : [];
  }

  return {
    getForActor,
    listForActor,
    summaryForEoc,
    duplicateCandidates,
  };
}

module.exports = { createIncidentQueryService };
