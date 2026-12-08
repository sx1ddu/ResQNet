const { distanceMeters } = require('../../shared/geo');
const {
  WEIGHTS,
  Z,
  PROXIMITY_NEAR_M,
  PROXIMITY_FAR_M,
  SUSPICIOUS_MAX,
  VERIFIED_MIN,
  HIGHLY_TRUSTED_MIN,
  MIN_CORROBORATING_VOTERS,
  CORROBORATION_LB,
  MODEL_VERSION,
} = require('./trustConfig');

function clamp(val, min, max) {
  if (!Number.isFinite(val)) return null;
  return Math.max(min, Math.min(max, val));
}

function safeUnit(val, fallback = 0.5) {
  const c = clamp(val, 0, 1);
  return c === null ? fallback : c;
}

function wilsonLowerBound(k, n, z = Z) {
  if (!Number.isFinite(n) || n <= 0 || !Number.isFinite(k) || k <= 0) return 0;
  const clampedK = Math.min(k, n);
  const p = clampedK / n;
  const z2 = z * z;
  const denom = 1 + z2 / n;
  const center = p + z2 / (2 * n);
  const margin = z * Math.sqrt((p * (1 - p)) / n + z2 / (4 * n * n));
  return Math.max(0, (center - margin) / denom);
}

function computeProximitySignal(reporterLocation, incidentLocation) {
  const repCoords = reporterLocation?.coordinates;
  const incCoords = incidentLocation?.coordinates;
  if (
    !Array.isArray(repCoords) ||
    repCoords.length < 2 ||
    !Array.isArray(incCoords) ||
    incCoords.length < 2 ||
    !Number.isFinite(repCoords[0]) ||
    !Number.isFinite(repCoords[1]) ||
    !Number.isFinite(incCoords[0]) ||
    !Number.isFinite(incCoords[1])
  ) {
    return { proximity: 0.5, proximityMeters: null };
  }

  const dist = distanceMeters(repCoords, incCoords);
  if (!Number.isFinite(dist)) {
    return { proximity: 0.5, proximityMeters: null };
  }

  let proximity;
  if (dist <= PROXIMITY_NEAR_M) {
    proximity = 1;
  } else if (dist >= PROXIMITY_FAR_M) {
    proximity = 0;
  } else {
    proximity = 1 - (dist - PROXIMITY_NEAR_M) / (PROXIMITY_FAR_M - PROXIMITY_NEAR_M);
  }

  return {
    proximity: safeUnit(proximity),
    proximityMeters: Math.round(dist),
  };
}

function computeAuthoritySignal(authorityStatus) {
  if (authorityStatus === 'confirmed') return 1.0;
  if (authorityStatus === 'rejected') return 0.0;
  return 0.5;
}

function computeClassifierSignal(confidence) {
  if (!Number.isFinite(confidence)) return 0.5;
  const norm = clamp(confidence, 0, 100) / 100;
  return safeUnit(0.3 + 0.4 * norm);
}

function trustState(score, { authorityStatus = 'pending', confirmVoters = 0, confirmLB = 0, disputeVoters = 0, disputeLB = 0 } = {}) {
  if (authorityStatus === 'rejected') return 'suspicious';
  if (score <= SUSPICIOUS_MAX) return 'suspicious';
  if (disputeVoters >= MIN_CORROBORATING_VOTERS && disputeLB >= CORROBORATION_LB) return 'suspicious';
  if (authorityStatus === 'confirmed' && score >= HIGHLY_TRUSTED_MIN) return 'highly_trusted';
  if (authorityStatus === 'confirmed') return 'verified';
  if (confirmVoters >= MIN_CORROBORATING_VOTERS && confirmLB >= CORROBORATION_LB && score >= VERIFIED_MIN) {
    return 'verified';
  }
  return 'unverified';
}

function computeTrust({ state, reporterReputation = 0.5, now = new Date() } = {}) {
  const { proximity, proximityMeters } = computeProximitySignal(state?.reporterLocation, state?.location);
  const reputation = safeUnit(reporterReputation, 0.5);

  const crowdSummary = state?.crowdSummary || {};
  const confirmCount = Number(crowdSummary.confirmCount || 0);
  const disputeCount = Number(crowdSummary.disputeCount || 0);
  const confirmVoters = Number(crowdSummary.confirmVoters || 0);
  const disputeVoters = Number(crowdSummary.disputeVoters || 0);
  const n = confirmCount + disputeCount;

  const confirmLB = crowdSummary.wilsonConfirmLB ?? wilsonLowerBound(confirmCount, n);
  const disputeLB = crowdSummary.wilsonDisputeLB ?? wilsonLowerBound(disputeCount, n);

  const crowd = n > 0 ? safeUnit(0.5 + 0.5 * (confirmLB - disputeLB), 0.5) : 0.5;
  const authorityStatus = state?.authorityVerification?.status || 'pending';
  const authority = computeAuthoritySignal(authorityStatus);
  const classifier = computeClassifierSignal(state?.aiAnalysis?.confidence);

  const rawScore =
    100 *
    (WEIGHTS.P * proximity +
      WEIGHTS.R * reputation +
      WEIGHTS.C * crowd +
      WEIGHTS.A * authority +
      WEIGHTS.K * classifier);

  const score = Math.max(0, Math.min(100, Math.round(rawScore)));
  const computedState = trustState(score, {
    authorityStatus,
    confirmVoters,
    confirmLB,
    disputeVoters,
    disputeLB,
  });

  return {
    modelVersion: MODEL_VERSION,
    signals: {
      proximity,
      proximityMeters,
      reputation,
      crowd,
      authority,
      classifier,
    },
    trustScore: score,
    trustState: computedState,
    computedAt: now,
  };
}

module.exports = {
  wilsonLowerBound,
  computeProximitySignal,
  computeAuthoritySignal,
  computeClassifierSignal,
  trustState,
  computeTrust,
};
