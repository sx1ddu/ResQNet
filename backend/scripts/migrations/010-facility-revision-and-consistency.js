const { deriveStatus } = require('../../src/domain/facility/capacityPolicy');

module.exports = {
  id: '010-facility-revision-and-consistency',
  description: 'Backfill facility revision, statusMode, consistent capacity/status, and deduplicate managedBy',
  async up(db, { dryRun }) {
    const col = db.collection('facilities');
    const all = await col.find({}).sort({ updatedAt: -1 }).toArray();
    if (dryRun) {
      return { totalFacilities: all.length };
    }

    const seenManagers = new Set();
    let updated = 0;

    for (const f of all) {
      const capacityTotal = Math.max(1, Math.floor(f.capacityTotal || 1));
      const capacityUsed = Math.min(capacityTotal, Math.max(0, Math.floor(f.capacityUsed || 0)));
      const statusMode = f.status === 'closed' ? 'manual_closed' : f.statusMode || 'auto';
      const status = deriveStatus({ capacityUsed, capacityTotal, statusMode });
      let managedBy = f.managedBy || null;

      if (managedBy) {
        const key = String(managedBy);
        if (seenManagers.has(key)) {
          managedBy = null;
        } else {
          seenManagers.add(key);
        }
      }

      await col.updateOne(
        { _id: f._id },
        {
          $set: {
            revision: typeof f.revision === 'number' ? f.revision : 0,
            capacityTotal,
            capacityUsed,
            statusMode,
            status,
            managedBy,
          },
        }
      );
      updated += 1;
    }

    await col.createIndex(
      { managedBy: 1 },
      { unique: true, partialFilterExpression: { managedBy: { $type: 'objectId' } } }
    );
    return { updated };
  },
  async verify(db) {
    const indexes = await db.collection('facilities').indexes();
    const hasUnique = indexes.some((i) => i.unique && i.key.managedBy === 1);
    if (!hasUnique) throw new Error('Migration 010 failed: facilities.managedBy unique index missing');
    return true;
  },
};
