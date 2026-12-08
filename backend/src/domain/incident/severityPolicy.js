const { LEVELS, SOS_MIN_SEVERITY } = require('./incident.constants');

const RANK = Object.freeze({
  low: 1,
  medium: 2,
  high: 3,
  critical: 4,
});

function rank(level) {
  return RANK[level] || 0;
}

function maxLevel(...levels) {
  let best = null;
  for (const lvl of levels) {
    if (lvl && rank(lvl) > rank(best)) {
      best = lvl;
    }
  }
  return best;
}

function floorFor(type) {
  return type === 'sos' ? SOS_MIN_SEVERITY : null;
}

function computeEffectiveSeverity({ reported = null, type = 'incident_report', suggested = null, override = null } = {}) {
  const sosFloor = floorFor(type);

  if (override && override.value && LEVELS.includes(override.value)) {
    return {
      severity: override.value,
      source: 'eoc',
      sosFloor,
    };
  }

  // Tie-break order: reporter > sos_floor > classifier
  const candidates = [
    { name: 'reporter', value: LEVELS.includes(reported) ? reported : null },
    { name: 'sos_floor', value: sosFloor },
    { name: 'classifier', value: LEVELS.includes(suggested) ? suggested : null },
  ].filter((c) => c.value !== null);

  if (candidates.length === 0) {
    return {
      severity: 'medium',
      source: 'default',
      sosFloor,
    };
  }

  let best = candidates[0];
  for (let i = 1; i < candidates.length; i += 1) {
    if (rank(candidates[i].value) > rank(best.value)) {
      best = candidates[i];
    }
  }

  return {
    severity: best.value,
    source: best.name,
    sosFloor,
  };
}

module.exports = {
  RANK,
  rank,
  maxLevel,
  floorFor,
  computeEffectiveSeverity,
};
