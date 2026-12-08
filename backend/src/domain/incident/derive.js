const { computeEffectiveSeverity } = require('./severityPolicy');
const { computeCategory, isEscalated } = require('./incidentRules');
const { computeTrust } = require('./trustPolicy');
const { resourcePlanFor } = require('./resourceRules');

function derive(state, { reporterReputation = 0.5, now = new Date() } = {}) {
  const sev = computeEffectiveSeverity({
    reported: state?.severityAssessment?.reported ?? null,
    type: state?.type || 'incident_report',
    suggested: state?.severityAssessment?.suggested ?? null,
    override: state?.severityAssessment?.override ?? null,
  });

  const category = computeCategory({
    override: state?.categoryAssessment?.override ?? null,
    reported: state?.categoryAssessment?.reported ?? null,
    suggested: state?.categoryAssessment?.suggested ?? null,
  });

  const verification = computeTrust({
    state,
    reporterReputation,
    now,
  });

  const escalated = isEscalated({
    ...state,
    severity: sev.severity,
  });

  const resourcePlan = resourcePlanFor(category, sev.severity);

  return {
    severity: sev.severity,
    'severityAssessment.source': sev.source,
    'severityAssessment.sosFloor': sev.sosFloor,
    category,
    verification,
    escalated,
    resourcePlan,
  };
}

module.exports = { derive };
