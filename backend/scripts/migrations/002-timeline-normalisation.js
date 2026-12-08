module.exports = {
  id: '002-timeline-normalisation',
  description: 'Normalise legacy incident timeline entries to structured TimelineEntry schema',
  async up(db, { dryRun }) {
    const col = db.collection('incidents');
    const filter = { 'timeline.0': { $exists: true }, 'timeline.0.eventType': { $exists: false } };
    if (dryRun) {
      return { wouldUpdate: await col.countDocuments(filter) };
    }

    const users = db.collection('users');
    let updated = 0;
    const cursor = col.find(filter).batchSize(500);

    for await (const doc of cursor) {
      const actorIds = [...new Set((doc.timeline || []).map((t) => t.actor).filter(Boolean))];
      const userDocs = actorIds.length
        ? await users.find({ _id: { $in: actorIds } }).project({ role: 1 }).toArray()
        : [];
      const roleMap = new Map(userDocs.map((u) => [String(u._id), u.role]));

      const normalized = (doc.timeline || []).map((entry, idx) => {
        if (entry.eventType) return entry;
        const prev = idx > 0 ? doc.timeline[idx - 1] : null;
        return {
          _id: entry._id,
          eventType: idx === 0 ? 'created' : 'status_changed',
          fromStatus: idx === 0 ? null : prev?.status || null,
          toStatus: entry.status || doc.status,
          actor: entry.actor || null,
          actorRole: entry.actor ? roleMap.get(String(entry.actor)) || 'legacy' : 'legacy',
          reason: entry.note || null,
          at: entry.at || doc.createdAt || new Date(),
        };
      });

      await col.updateOne({ _id: doc._id }, { $set: { timeline: normalized } });
      updated += 1;
    }

    return { updated };
  },
  async verify(db) {
    const bad = await db
      .collection('incidents')
      .countDocuments({ 'timeline.0': { $exists: true }, 'timeline.0.eventType': { $exists: false } });
    if (bad > 0) throw new Error(`Migration 002 failed: ${bad} incidents still have unnormalised timelines`);
    return true;
  },
};
