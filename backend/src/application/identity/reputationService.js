const { ORG_ROLES } = require('../../domain/identity/roles');

const CACHE_TTL_MS = 60 * 1000;

function createReputationService({ models, clock = () => new Date() }) {
  const { User, Incident } = models;
  const cache = new Map();

  async function forUser(userId) {
    const key = String(userId);
    const now = clock();
    const cached = cache.get(key);
    if (cached && now.getTime() - cached.at < CACHE_TTL_MS) {
      return cached.value;
    }

    try {
      const [user, confirmed, rejected, falseAlarm] = await Promise.all([
        User.findById(userId).select('role verification.status createdAt').lean(),
        Incident.countDocuments({ reportedBy: userId, 'authorityVerification.status': 'confirmed' }),
        Incident.countDocuments({ reportedBy: userId, 'authorityVerification.status': 'rejected' }),
        Incident.countDocuments({ reportedBy: userId, 'resolution.code': 'false_alarm' }),
      ]);

      if (!user) return 0.5;

      const isApprovedOrg = ORG_ROLES.includes(user.role) && user.verification?.status === 'approved';
      const startingBase = isApprovedOrg ? 0.6 : 0.5;
      const raw = startingBase + 0.1 * Math.min(confirmed, 4) - 0.2 * Math.min(rejected + falseAlarm, 2);
      let rep = Math.max(0, Math.min(1, raw));

      const accountAgeHours = user.createdAt ? (now.getTime() - new Date(user.createdAt).getTime()) / 3600000 : 0;
      if (accountAgeHours < 24 && !isApprovedOrg) {
        rep = Math.min(rep, 0.3);
      }

      cache.set(key, { value: rep, at: now.getTime() });
      return rep;
    } catch {
      return 0.5;
    }
  }

  function clearCache() {
    cache.clear();
  }

  return { forUser, clearCache };
}

module.exports = { createReputationService };
