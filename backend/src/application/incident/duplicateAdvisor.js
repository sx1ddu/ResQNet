const { scoreCandidate } = require('../../domain/incident/duplicatePolicy');

function createDuplicateAdvisor({ repo, config = {}, logger = console, clock = () => new Date() }) {
  const windowHours = config.DUPLICATE_WINDOW_HOURS || 6;

  async function findSuggestion({ location, category, title, description, selfId = null }) {
    try {
      const now = clock();
      const since = new Date(now.getTime() - windowHours * 3600000);
      const rawCandidates = await repo.findDuplicateCandidates({ location, since, selfId, limit: 50 });

      let best = null;
      for (const cand of rawCandidates) {
        const res = scoreCandidate(
          { title, description, category, createdAt: now },
          cand,
          { maxDistanceMeters: 500, windowHours }
        );
        if (!res.eligible || !res.suggest) continue;
        if (!best || res.score > best.score) {
          best = {
            candidateId: cand._id,
            score: res.score,
            components: res.components,
          };
        }
      }
      return best;
    } catch (err) {
      logger.warn?.({ err: err.message }, '[duplicateAdvisor] Candidate lookup failed; continuing without suggestion');
      return null;
    }
  }

  async function candidates(incident, { limit = 10 } = {}) {
    const windowMs = windowHours * 3600000;
    const baseTime = incident.createdAt ? new Date(incident.createdAt) : clock();
    const since = new Date(baseTime.getTime() - windowMs);
    const raw = await repo.findDuplicateCandidates({
      location: incident.location,
      since,
      selfId: incident._id,
      limit: 50,
    });

    return raw
      .map((cand) => {
        const scored = scoreCandidate(incident, cand, { maxDistanceMeters: 500, windowHours });
        return {
          id: String(cand._id),
          title: cand.title,
          category: cand.category,
          status: cand.status,
          distanceMeters: Math.round(cand.distanceMeters || 0),
          createdAt: cand.createdAt,
          eligible: scored.eligible,
          score: scored.score,
          components: scored.components,
        };
      })
      .slice(0, limit);
  }

  return { findSuggestion, candidates };
}

module.exports = { createDuplicateAdvisor };
