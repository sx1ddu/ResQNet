const { wilsonLowerBound } = require('../../src/domain/incident/trustPolicy');

module.exports = {
  id: '003-incident-votes-collection',
  description: 'Migrate embedded crowdVotes[] to incident_votes collection and compute crowdSummary',
  async up(db, { dryRun }) {
    const incidents = db.collection('incidents');
    const votes = db.collection('incident_votes');
    const users = db.collection('users');
    const filter = { crowdVotes: { $exists: true, $ne: [] } };

    if (dryRun) {
      return { wouldMigrateIncidents: await incidents.countDocuments(filter) };
    }

    let processed = 0;
    const cursor = incidents.find(filter).batchSize(200);
    for await (const inc of cursor) {
      const latestByUser = new Map();
      for (const v of inc.crowdVotes || []) {
        if (!v.user || !['confirm', 'dispute'].includes(v.vote)) continue;
        const uid = String(v.user);
        const existing = latestByUser.get(uid);
        const at = v.at ? new Date(v.at) : new Date(inc.createdAt || Date.now());
        if (!existing || at >= existing.at) {
          latestByUser.set(uid, { userId: v.user, vote: v.vote, at });
        }
      }

      const ops = [];
      let confirmCount = 0;
      let disputeCount = 0;
      for (const entry of latestByUser.values()) {
        const u = await users.findOne({ _id: entry.userId }, { projection: { role: 1 } });
        if (entry.vote === 'confirm') confirmCount += 1;
        else disputeCount += 1;

        ops.push({
          updateOne: {
            filter: { incident: inc._id, voter: entry.userId },
            update: {
              $set: {
                vote: entry.vote,
                weight: 1.0,
                claimedDistanceMeters: null,
                voterRoleAtVote: u?.role || 'citizen',
                updatedAt: entry.at,
              },
              $setOnInsert: {
                incident: inc._id,
                voter: entry.userId,
                createdAt: entry.at,
              },
            },
            upsert: true,
          },
        });
      }

      if (ops.length > 0) await votes.bulkWrite(ops);
      const n = confirmCount + disputeCount;
      await incidents.updateOne(
        { _id: inc._id },
        {
          $set: {
            crowdSummary: {
              confirmCount,
              disputeCount,
              confirmVoters: confirmCount,
              disputeVoters: disputeCount,
              wilsonConfirmLB: wilsonLowerBound(confirmCount, n),
              wilsonDisputeLB: wilsonLowerBound(disputeCount, n),
              updatedAt: new Date(),
            },
          },
        }
      );
      processed += 1;
    }

    await votes.createIndex({ incident: 1, voter: 1 }, { unique: true });
    await votes.createIndex({ voter: 1, createdAt: -1 });
    return { processed };
  },
  async verify(db) {
    const indexes = await db.collection('incident_votes').indexes();
    const hasUnique = indexes.some((i) => i.unique && i.key.incident === 1 && i.key.voter === 1);
    if (!hasUnique) throw new Error('Migration 003 failed: unique index on incident_votes missing');
    return true;
  },
};
