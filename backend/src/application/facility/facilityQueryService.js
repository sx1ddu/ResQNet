const { assertCan } = require('../../domain/identity/permissions');
const { NotFoundError } = require('../../shared/errors');

function createFacilityQueryService({ models }) {
  const { Facility } = models;

  async function listPublic({ type = null, status = null } = {}) {
    const filter = {};
    if (type) filter.type = type;
    if (status) filter.status = status;
    return Facility.find(filter).sort({ type: 1, name: 1 }).lean();
  }

  async function list(actor, { type = null, status = null } = {}) {
    assertCan(actor, 'facility.list');
    const filter = {};
    if (type) filter.type = type;
    if (status) filter.status = status;
    return Facility.find(filter)
      .sort({ type: 1, name: 1 })
      .populate('managedBy', 'name organizationName')
      .lean();
  }

  async function mine(actor) {
    assertCan(actor, 'facility.readOwn');
    const doc = await Facility.findOne({ managedBy: actor.id })
      .populate('managedBy', 'name organizationName')
      .lean();
    if (!doc) {
      throw new NotFoundError('FACILITY_NOT_FOUND', 'No facility registered for your account');
    }
    return doc;
  }

  async function nearestAvailable({ coordinates = null, type = 'shelter', limit = 3 } = {}) {
    const query = { type, status: 'operational' };
    if (Array.isArray(coordinates) && coordinates.length >= 2) {
      return Facility.aggregate([
        {
          $geoNear: {
            near: { type: 'Point', coordinates },
            distanceField: 'distanceMeters',
            spherical: true,
            query,
          },
        },
        { $limit: limit },
      ]);
    }
    return Facility.find(query).limit(limit).lean();
  }

  return { listPublic, list, mine, nearestAvailable };
}

module.exports = { createFacilityQueryService };
