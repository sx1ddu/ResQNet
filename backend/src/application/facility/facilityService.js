const { assertCan } = require('../../domain/identity/permissions');
const { AUTHORITY } = require('../../domain/identity/roles');
const { deriveStatus, validateOccupancy } = require('../../domain/facility/capacityPolicy');
const { assertFacilityCreateAllowed } = require('../../domain/facility/facilityRules');
const { ConflictError, NotFoundError } = require('../../shared/errors');

function createFacilityService({ models }) {
  const { Facility, User } = models;

  async function create(actor, input) {
    assertCan(actor, 'facility.create');

    let managedBy = actor.id;
    let managedByUser = null;
    if (AUTHORITY.includes(actor.role)) {
      if (input.managedBy) {
        managedByUser = await User.findById(input.managedBy).select('role verification.status').lean();
        if (!managedByUser) throw new NotFoundError('USER_NOT_FOUND', 'Manager user not found');
        managedBy = input.managedBy;
      } else {
        managedBy = null;
      }
    }

    assertFacilityCreateAllowed(actor, { type: input.type, managedByUser });
    validateOccupancy({ capacityUsed: 0, capacityTotal: input.capacityTotal });

    try {
      const created = await Facility.create({
        type: input.type,
        name: input.name,
        location: {
          type: 'Point',
          coordinates: [input.location.lng, input.location.lat],
          address: input.location.address || '',
        },
        capacityTotal: input.capacityTotal,
        capacityUsed: 0,
        status: 'operational',
        statusMode: 'auto',
        resources: input.resources || [],
        contactPhone: input.contactPhone || '',
        managedBy,
        revision: 0,
        isDemoData: false,
      });

      const doc = await Facility.findById(created._id).populate('managedBy', 'name organizationName').lean();
      return {
        result: doc,
        events: [{ type: 'facility.updated', resource: 'facility', id: String(doc._id), revision: doc.revision, facility: doc }],
      };
    } catch (err) {
      if (err?.code === 11000) {
        throw new ConflictError('FACILITY_EXISTS', 'This manager already has a registered facility');
      }
      throw err;
    }
  }

  async function updateProfile(actor, id, input) {
    const cur = await Facility.findById(id).lean();
    if (!cur) throw new NotFoundError('FACILITY_NOT_FOUND', 'Facility not found');

    assertCan(actor, 'facility.update', cur);

    if (cur.revision !== input.expectedRevision) {
      throw new ConflictError('STALE_REVISION', 'Facility was modified elsewhere', {
        details: { currentRevision: cur.revision, capacityUsed: cur.capacityUsed },
      });
    }

    const nextTotal = input.capacityTotal ?? cur.capacityTotal;
    validateOccupancy({ capacityUsed: cur.capacityUsed, capacityTotal: nextTotal });
    const nextStatus = deriveStatus({
      capacityUsed: cur.capacityUsed,
      capacityTotal: nextTotal,
      statusMode: cur.statusMode,
    });

    const sets = {
      capacityTotal: nextTotal,
      status: nextStatus,
    };
    if (input.name !== undefined) sets.name = input.name;
    if (input.contactPhone !== undefined) sets.contactPhone = input.contactPhone;
    if (input.resources !== undefined) sets.resources = input.resources;
    if (input.address !== undefined) sets['location.address'] = input.address;
    if (input.location !== undefined && AUTHORITY.includes(actor.role)) {
      sets.location = {
        type: 'Point',
        coordinates: [input.location.lng, input.location.lat],
        address: input.location.address ?? cur.location?.address ?? '',
      };
    }

    const updated = await Facility.findOneAndUpdate(
      { _id: id, revision: cur.revision },
      { $set: sets, $inc: { revision: 1 } },
      { returnDocument: 'after', runValidators: true }
    )
      .populate('managedBy', 'name organizationName')
      .lean();

    if (!updated) {
      throw new ConflictError('STALE_REVISION', 'Facility was modified concurrently');
    }

    return {
      result: updated,
      events: [{ type: 'facility.updated', resource: 'facility', id: String(updated._id), revision: updated.revision, facility: updated }],
    };
  }

  async function updateOccupancy(actor, id, input) {
    const cur = await Facility.findById(id).lean();
    if (!cur) throw new NotFoundError('FACILITY_NOT_FOUND', 'Facility not found');

    assertCan(actor, 'facility.updateOccupancy', cur);

    // Close/open mode
    if (input.closed !== undefined) {
      if (cur.revision !== input.expectedRevision) {
        throw new ConflictError('STALE_REVISION', 'Facility was modified elsewhere', {
          details: { currentRevision: cur.revision, capacityUsed: cur.capacityUsed },
        });
      }
      const statusMode = input.closed ? 'manual_closed' : 'auto';
      const status = deriveStatus({
        capacityUsed: cur.capacityUsed,
        capacityTotal: cur.capacityTotal,
        statusMode,
      });
      const updated = await Facility.findOneAndUpdate(
        { _id: id, revision: cur.revision },
        { $set: { statusMode, status }, $inc: { revision: 1 } },
        { returnDocument: 'after', runValidators: true }
      )
        .populate('managedBy', 'name organizationName')
        .lean();
      if (!updated) throw new ConflictError('STALE_REVISION', 'Facility was modified concurrently');
      return {
        result: updated,
        events: [{ type: 'facility.updated', resource: 'facility', id: String(updated._id), revision: updated.revision, facility: updated }],
      };
    }

    // Absolute mode
    if (input.capacityUsed !== undefined) {
      if (cur.revision !== input.expectedRevision) {
        throw new ConflictError('STALE_REVISION', 'Facility was modified elsewhere', {
          details: { currentRevision: cur.revision, capacityUsed: cur.capacityUsed },
        });
      }
      validateOccupancy({ capacityUsed: input.capacityUsed, capacityTotal: cur.capacityTotal });
      const status = deriveStatus({
        capacityUsed: input.capacityUsed,
        capacityTotal: cur.capacityTotal,
        statusMode: cur.statusMode,
      });
      const updated = await Facility.findOneAndUpdate(
        { _id: id, revision: cur.revision },
        { $set: { capacityUsed: input.capacityUsed, status }, $inc: { revision: 1 } },
        { returnDocument: 'after', runValidators: true }
      )
        .populate('managedBy', 'name organizationName')
        .lean();
      if (!updated) throw new ConflictError('STALE_REVISION', 'Facility was modified concurrently');
      return {
        result: updated,
        events: [{ type: 'facility.updated', resource: 'facility', id: String(updated._id), revision: updated.revision, facility: updated }],
      };
    }

    // Delta mode (atomic guarded update)
    const delta = input.delta;
    const filter = { _id: id };
    if (delta > 0) {
      filter.statusMode = 'auto';
      filter.$expr = { $lte: [{ $add: ['$capacityUsed', delta] }, '$capacityTotal'] };
    } else if (delta < 0) {
      filter.capacityUsed = { $gte: -delta };
    }

    const updated = await Facility.findOneAndUpdate(
      filter,
      [
        { $set: { capacityUsed: { $add: ['$capacityUsed', delta] } } },
        {
          $set: {
            status: {
              $cond: [
                { $eq: ['$statusMode', 'manual_closed'] },
                'closed',
                { $cond: [{ $gte: ['$capacityUsed', '$capacityTotal'] }, 'full', 'operational'] },
              ],
            },
            revision: { $add: ['$revision', 1] },
          },
        },
      ],
      { returnDocument: 'after', updatePipeline: true }
    )
      .populate('managedBy', 'name organizationName')
      .lean();

    if (!updated) {
      const fresh = await Facility.findById(id).lean();
      if (!fresh) throw new NotFoundError('FACILITY_NOT_FOUND', 'Facility not found');
      if (delta > 0 && fresh.statusMode === 'manual_closed') {
        throw new ConflictError('FACILITY_CLOSED', 'Closed facility cannot accept new occupancy');
      }
      throw new ConflictError('CAPACITY_EXCEEDED', 'Occupancy delta violates facility capacity bounds', {
        details: { capacityTotal: fresh.capacityTotal, capacityUsed: fresh.capacityUsed },
      });
    }

    return {
      result: updated,
      events: [{ type: 'facility.updated', resource: 'facility', id: String(updated._id), revision: updated.revision, facility: updated }],
    };
  }

  return { create, updateProfile, updateOccupancy };
}

module.exports = { createFacilityService };
