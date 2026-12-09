const mongoose = require('mongoose');
const { OPEN_STATUSES } = require('../../domain/incident/incident.constants');
const { isDatabaseConnected } = require('../../config/database');
const { DatabaseUnavailableError } = require('../../shared/errors');

// Keyset cursor. It records every sort key of the list (createdAt, _id and, for the
// claimable scope, escalated) so that the next page continues exactly after the last item.
function encodeCursor(doc, { withEscalated = false } = {}) {
  if (!doc || !doc.createdAt || !doc._id) return null;
  const payload = { t: new Date(doc.createdAt).toISOString(), id: String(doc._id) };
  if (withEscalated) payload.e = Boolean(doc.escalated);
  return Buffer.from(JSON.stringify(payload)).toString('base64url');
}

function decodeCursor(cursor) {
  if (!cursor) return null;
  try {
    const parsed = JSON.parse(Buffer.from(cursor, 'base64url').toString('utf8'));
    if (!parsed?.t || !parsed?.id || !/^[0-9a-fA-F]{24}$/.test(String(parsed.id))) return null;
    const d = new Date(parsed.t);
    if (Number.isNaN(d.getTime())) return null;
    const out = { t: d, id: String(parsed.id) };
    if (typeof parsed.e === 'boolean') out.e = parsed.e;
    return out;
  } catch {
    return null;
  }
}

function cursorCondition(decoded, { withEscalated = false } = {}) {
  const afterTime = [
    { createdAt: { $lt: decoded.t } },
    { createdAt: decoded.t, _id: { $lt: new mongoose.Types.ObjectId(decoded.id) } },
  ];
  if (!withEscalated || typeof decoded.e !== 'boolean') {
    return { $or: afterTime };
  }
  // Sort is escalated DESC (true first), then createdAt DESC, _id DESC.
  const sameGroup = afterTime.map((c) => ({ escalated: decoded.e, ...c }));
  if (decoded.e) {
    return { $or: [...sameGroup, { escalated: { $ne: true } }] };
  }
  return { $or: sameGroup.map((c) => ({ ...c, escalated: { $ne: true } })) };
}

function buildScopeFilter(scope, actor, filters = {}) {
  const query = {};
  switch (scope) {
    case 'mine':
      query.reportedBy = actor.id;
      break;
    case 'nearby': {
      query.status = { $in: [...OPEN_STATUSES] };
      query.duplicateOf = null;
      if (filters.bbox) {
        // GeoJSON polygon so the 2dsphere index (I1) is used ($box only works with legacy 2d indexes).
        const [minLng, minLat, maxLng, maxLat] = filters.bbox;
        query.location = {
          $geoWithin: {
            $geometry: {
              type: 'Polygon',
              coordinates: [
                [
                  [minLng, minLat],
                  [maxLng, minLat],
                  [maxLng, maxLat],
                  [minLng, maxLat],
                  [minLng, minLat],
                ],
              ],
            },
          },
        };
      }
      break;
    }
    case 'assigned':
      query.assignedTeam = actor.id;
      query.status = { $in: ['dispatched', 'in_progress'] };
      break;
    case 'claimable':
      query.status = { $in: ['reported', 'acknowledged'] };
      query.assignedTeam = null;
      query.duplicateOf = null;
      break;
    case 'handover': {
      const oneHourAgo = new Date(Date.now() - 3600000);
      query.$or = [
        { 'assignment.previousTeam': actor.id, 'assignment.assignedAt': { $gte: oneHourAgo } },
        { timeline: { $elemMatch: { eventType: 'unassigned', 'data.previousTeamId': actor.id, at: { $gte: oneHourAgo } } } },
      ];
      break;
    }
    case 'all':
    default:
      break;
  }

  // A caller-supplied status filter may only NARROW a scope's own status constraint
  // (e.g. scope=nearby is limited to open incidents). Previously it replaced it, so
  // `scope=nearby&status=rejected` listed closed incidents to citizens.
  const requested = filters.statuses || (filters.status ? [filters.status] : null);
  if (requested) {
    const scopeAllowed = query.status?.$in || null;
    const allowed = scopeAllowed ? requested.filter((st) => scopeAllowed.includes(st)) : requested;
    query.status = { $in: allowed };
  }
  if (filters.severity) query.severity = filters.severity;
  if (filters.category) query.category = filters.category;
  if (filters.type) query.type = filters.type;
  if (filters.trustState) query['verification.trustState'] = filters.trustState;
  if (filters.trustStates) query['verification.trustState'] = { $in: filters.trustStates };
  if (filters.escalated === true) query.escalated = true;
  // Never let a filter replace a scope's ownership constraint (scope=assigned is the caller's own team).
  if (filters.unassigned === true && scope !== 'assigned') query.assignedTeam = null;

  return query;
}

function createIncidentRepository(models) {
  const { Incident } = models;

  return {
    async findById(id, { select = null, populateTeam = true } = {}) {
      let q = Incident.findById(id);
      if (select) q = q.select(select);
      if (populateTeam) {
        q = q
          .populate('assignedTeam', 'name organizationName role')
          .populate('reportedBy', 'name phone role createdAt');
      }
      return q.lean();
    },

    async findByIdempotencyKey(reportedBy, idempotencyKey) {
      return Incident.findOne({ reportedBy, idempotencyKey })
        .populate('assignedTeam', 'name organizationName role')
        .populate('reportedBy', 'name phone role createdAt')
        .lean();
    },

    async create(doc) {
      const created = await Incident.create(doc);
      return this.findById(created._id);
    },

    async conditionalUpdate(id, filter, update) {
      const updated = await Incident.findOneAndUpdate({ _id: id, ...filter }, update, {
        returnDocument: 'after',
        runValidators: true,
      })
        .populate('assignedTeam', 'name organizationName role')
        .populate('reportedBy', 'name phone role createdAt')
        .lean();
      return updated;
    },

    async updateOne(filter, update) {
      return Incident.updateOne(filter, update);
    },

    async countDocuments(filter) {
      return Incident.countDocuments(filter);
    },

    async exists(filter) {
      return Incident.exists(filter);
    },

    async listByScope(scope, actor, filters = {}, { cursor = null, limit = 25 } = {}) {
      const query = buildScopeFilter(scope, actor, filters);
      const withEscalated = scope === 'claimable';
      const decoded = decodeCursor(cursor);
      if (decoded) {
        query.$and = query.$and || [];
        query.$and.push(cursorCondition(decoded, { withEscalated }));
      }

      const sort = withEscalated
        ? { escalated: -1, createdAt: -1, _id: -1 }
        : { createdAt: -1, _id: -1 };

      const items = await Incident.find(query)
        .sort(sort)
        .limit(limit + 1)
        .populate('assignedTeam', 'name organizationName role')
        .populate('reportedBy', 'name phone role createdAt')
        .lean();

      const hasMore = items.length > limit;
      const slice = hasMore ? items.slice(0, limit) : items;
      const nextCursor = hasMore && slice.length > 0 ? encodeCursor(slice[slice.length - 1], { withEscalated }) : null;

      return { items: slice, nextCursor, hasMore };
    },

    async findDuplicateCandidates({ location, since, selfId = null, limit = 50 }) {
      const matchQuery = {
        status: { $in: ['reported', 'acknowledged', 'dispatched', 'in_progress', 'resolved'] },
        duplicateOf: null,
        createdAt: { $gte: since },
      };
      if (selfId) {
        matchQuery._id = { $ne: selfId };
      }
      return Incident.aggregate([
        {
          $geoNear: {
            near: { type: 'Point', coordinates: location.coordinates },
            distanceField: 'distanceMeters',
            maxDistance: 500,
            spherical: true,
            query: matchQuery,
          },
        },
        { $limit: limit },
        {
          $project: {
            title: 1,
            description: 1,
            category: 1,
            status: 1,
            createdAt: 1,
            distanceMeters: 1,
          },
        },
      ]);
    },

    async summaryForEoc() {
      const [agg] = await Incident.aggregate([
        {
          $facet: {
            byStatus: [{ $group: { _id: '$status', count: { $sum: 1 } } }],
            openBySeverity: [
              { $match: { status: { $in: [...OPEN_STATUSES] } } },
              { $group: { _id: '$severity', count: { $sum: 1 } } },
            ],
            escalatedOpen: [
              { $match: { escalated: true } },
              { $count: 'count' },
            ],
            unassignedSos: [
              { $match: { type: 'sos', assignedTeam: null, status: { $in: ['reported', 'acknowledged'] } } },
              { $count: 'count' },
            ],
            pendingVerification: [
              { $match: { status: { $in: [...OPEN_STATUSES] }, 'authorityVerification.status': 'pending' } },
              { $count: 'count' },
            ],
            linkedCount: [
              { $match: { duplicateOf: { $ne: null } } },
              { $count: 'count' },
            ],
          },
        },
      ]);

      const statusCounts = {};
      for (const row of agg?.byStatus || []) statusCounts[row._id] = row.count;
      const openTotal = OPEN_STATUSES.reduce((acc, s) => acc + (statusCounts[s] || 0), 0);

      const severityCounts = { low: 0, medium: 0, high: 0, critical: 0 };
      for (const row of agg?.openBySeverity || []) severityCounts[row._id] = row.count;

      return {
        openTotal,
        byStatus: statusCounts,
        openBySeverity: severityCounts,
        escalatedOpen: agg?.escalatedOpen?.[0]?.count || 0,
        unassignedSos: agg?.unassignedSos?.[0]?.count || 0,
        pendingVerification: agg?.pendingVerification?.[0]?.count || 0,
        mergedCount: statusCounts.merged || 0,
        rejectedCount: statusCounts.rejected || 0,
        resolvedCount: statusCounts.resolved || 0,
      };
    },

    async countLinkedReports(targetId) {
      return Incident.countDocuments({ duplicateOf: targetId });
    },

    ensureDbReady() {
      if (!isDatabaseConnected()) {
        throw new DatabaseUnavailableError();
      }
    },
  };
}

module.exports = { createIncidentRepository, buildScopeFilter, encodeCursor, decodeCursor, cursorCondition };
