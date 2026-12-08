module.exports = {
  id: '005-legacy-auto-merge-review',
  description: 'Revert recent legacy auto-merged incidents to reported with advisory duplicateSuggestion',
  async up(db, { dryRun }) {
    const col = db.collection('incidents');
    const sevenDaysAgo = new Date(Date.now() - 7 * 86400000);
    const candidates = await col
      .find({
        status: 'merged',
        duplicateSuggestion: null,
        timeline: { $not: { $elemMatch: { eventType: 'merged', actorRole: { $in: ['eoc', 'admin'] } } } },
      })
      .toArray();

    if (dryRun) {
      return { wouldReview: candidates.length };
    }

    let reverted = 0;
    let annotated = 0;
    const now = new Date();

    for (const doc of candidates) {
      const isRecent = doc.createdAt && new Date(doc.createdAt) >= sevenDaysAgo;
      if (isRecent && doc.duplicateOf) {
        await col.updateOne(
          { _id: doc._id },
          {
            $set: {
              status: 'reported',
              duplicateSuggestion: {
                candidateId: doc.duplicateOf,
                score: null,
                components: { text: 0, distance: 0, time: 0 },
                status: 'open',
                suggestedAt: now,
              },
              duplicateOf: null,
            },
            $push: {
              timeline: {
                eventType: 'unmerged',
                fromStatus: 'merged',
                toStatus: 'reported',
                actor: null,
                actorRole: 'system',
                reason: 'Legacy automatic merge reverted for EOC review (migration 005)',
                at: now,
              },
            },
            $inc: { revision: 1 },
          }
        );
        reverted += 1;
      } else {
        await col.updateOne(
          { _id: doc._id },
          {
            $push: {
              timeline: {
                eventType: 'merged',
                fromStatus: 'reported',
                toStatus: 'merged',
                actor: null,
                actorRole: 'system',
                reason: 'Legacy automatic merge (not reviewed)',
                at: now,
              },
            },
          }
        );
        annotated += 1;
      }
    }

    return { reverted, annotated };
  },
  async verify(db) {
    const bad = await db.collection('incidents').countDocuments({ status: 'merged', duplicateOf: null });
    if (bad > 0) throw new Error(`Migration 005 failed: ${bad} merged incidents without duplicateOf`);
    return true;
  },
};
