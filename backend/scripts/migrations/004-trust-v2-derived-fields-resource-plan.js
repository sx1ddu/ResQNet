const { derive } = require('../../src/domain/incident/derive');

module.exports = {
  id: '004-trust-v2-derived-fields-resource-plan',
  description: 'Recompute Trust v2, escalated flag, resourcePlan, and aiAnalysis status',
  async up(db, { dryRun }) {
    const col = db.collection('incidents');
    const filter = { 'verification.modelVersion': { $ne: 2 } };
    if (dryRun) {
      return { wouldUpdate: await col.countDocuments(filter) };
    }

    let updated = 0;
    const cursor = col.find(filter).batchSize(500);
    const now = new Date();
    let ops = [];

    for await (const doc of cursor) {
      const derived = derive(doc, { reporterReputation: 0.5, now });
      const aiSource = doc.aiAnalysis?.source;
      const aiStatus = doc.aiAnalysis?.status || (aiSource === 'gemini' ? 'completed' : 'skipped');
      const aiProvider = doc.aiAnalysis?.provider || (aiSource === 'gemini' ? 'gemini' : 'rules');

      ops.push({
        updateOne: {
          filter: { _id: doc._id },
          update: {
            $set: {
              ...derived,
              'aiAnalysis.status': aiStatus,
              'aiAnalysis.provider': aiProvider,
            },
          },
        },
      });

      if (ops.length >= 500) {
        const res = await col.bulkWrite(ops);
        updated += res.modifiedCount;
        ops = [];
      }
    }

    if (ops.length > 0) {
      const res = await col.bulkWrite(ops);
      updated += res.modifiedCount;
    }

    return { updated };
  },
  async verify(db) {
    const stale = await db.collection('incidents').countDocuments({ 'verification.modelVersion': { $ne: 2 } });
    if (stale > 0) throw new Error(`Migration 004 failed: ${stale} incidents still lack Trust v2`);
    return true;
  },
};
