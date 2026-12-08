const { assertCan } = require('../../domain/identity/permissions');
const { OPEN_STATUSES } = require('../../domain/incident/incident.constants');
const { distanceMeters } = require('../../shared/geo');

function createTeamQueryService({ models }) {
  const { User, Incident } = models;

  async function eligibleTeams(actor, { near = null } = {}) {
    assertCan(actor, 'team.list');

    const [teams, activeCounts] = await Promise.all([
      User.find({
        role: 'rescue_team',
        accountStatus: 'active',
        'verification.status': 'approved',
      })
        .select('name organizationName baseLocation')
        .lean(),
      Incident.aggregate([
        { $match: { assignedTeam: { $ne: null }, status: { $in: [...OPEN_STATUSES] } } },
        { $group: { _id: '$assignedTeam', count: { $sum: 1 } } },
      ]),
    ]);

    const countMap = new Map(activeCounts.map((r) => [String(r._id), r.count]));
    const list = teams.map((t) => {
      let dist = null;
      if (near && Array.isArray(t.baseLocation?.coordinates) && t.baseLocation.coordinates.length >= 2) {
        dist = Math.round(distanceMeters(near, t.baseLocation.coordinates));
      }
      return {
        id: String(t._id),
        name: t.organizationName || t.name,
        activeAssignments: countMap.get(String(t._id)) || 0,
        distanceMeters: dist,
      };
    });

    list.sort((a, b) => {
      if (a.distanceMeters !== null && b.distanceMeters !== null) {
        return a.distanceMeters - b.distanceMeters;
      }
      return a.activeAssignments - b.activeAssignments;
    });

    return list;
  }

  return { eligibleTeams };
}

module.exports = { createTeamQueryService };
