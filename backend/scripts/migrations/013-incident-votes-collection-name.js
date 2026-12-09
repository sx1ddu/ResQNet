const { Types: { ObjectId } } = require('mongoose');
const { wilsonLowerBound } = require('../../src/domain/incident/trustPolicy');

// Before this release the IncidentVote model had no explicit collection name, so Mongoose stored
// live votes in 'incidentvotes' while migration 003 (and the documentation) used 'incident_votes'.
// This moves any votes from 'incidentvotes' into 'incident_votes' (newest vote per incident+voter
// wins), drops the old collection and recomputes crowdSummary for every affected incident.
// Trust scores are refreshed by the application on the next vote/decision for that incident.
const OLD = 'incidentvotes';
const NEW = 'incident_votes';

module.exports = {
  id: '013-incident-votes-collection-name',
  description: "Move votes from the pluralised 'incidentvotes' collection into 'incident_votes' and recompute crowdSummary",
  async up(db, { dryRun }) {
    const exists = (await db.listCollections({ name: OLD }, { nameOnly: true }).toArray()).length > 0;
    if (!exists) return { moved: 0, note: `no '${OLD}' collection` };
    const old = db.collection(OLD);
    const target = db.collection(NEW);
    if (dryRun) return { wouldMove: await old.countDocuments() };

    let moved = 0;
    let keptExisting = 0;
    const affected = new Set();
    for await (const v of old.find({})) {
      affected.add(String(v.incident));
      const existing = await target.findOne({ incident: v.incident, voter: v.voter });
      if (existing && new Date(existing.updatedAt || 0) >= new Date(v.updatedAt || 0)) {
        keptExisting += 1;
        continue;
      }
      const { _id, ...rest } = v;
      await target.updateOne(
        { incident: v.incident, voter: v.voter },
        { $set: rest, $setOnInsert: { _id } },
        { upsert: true }
      );
      moved += 1;
    }

    const incidents = db.collection('incidents');
    for (const id of affected) {
      const incidentId = new ObjectId(id);
      const stats = await target
        .aggregate([
          { $match: { incident: incidentId } },
          { $group: { _id: '$vote', weighted: { $sum: '$weight' }, fullVoters: { $sum: { $cond: [{ $eq: ['$weight', 1] }, 1, 0] } } } },
        ])
        .toArray();
      const by = new Map(stats.map((s) => [s._id, s]));
      const confirmCount = Math.floor(by.get('confirm')?.weighted || 0);
      const disputeCount = Math.floor(by.get('dispute')?.weighted || 0);
      const n = confirmCount + disputeCount;
      await incidents.updateOne(
        { _id: incidentId },
        {
          $set: {
            crowdSummary: {
              confirmCount,
              disputeCount,
              confirmVoters: by.get('confirm')?.fullVoters || 0,
              disputeVoters: by.get('dispute')?.fullVoters || 0,
              wilsonConfirmLB: wilsonLowerBound(confirmCount, n),
              wilsonDisputeLB: wilsonLowerBound(disputeCount, n),
              updatedAt: new Date(),
            },
          },
          $inc: { revision: 1 },
        }
      );
    }

    await old.drop();
    await target.createIndex({ incident: 1, voter: 1 }, { unique: true });
    await target.createIndex({ voter: 1, createdAt: -1 });
    return { moved, keptExisting, incidentsRecomputed: affected.size };
  },
  async verify(db) {
    const leftover = (await db.listCollections({ name: OLD }, { nameOnly: true }).toArray()).length;
    if (leftover) throw new Error(`Migration 013 failed: '${OLD}' collection still present`);
    return true;
  },
};
