const { computeEffectiveSeverity } = require('../../src/domain/incident/severityPolicy');
const { computeCategory } = require('../../src/domain/incident/incidentRules');

module.exports = {
  id: '001-incident-revision-and-assessments',
  description: 'Add revision, severityAssessment, categoryAssessment, and location.source to incidents',
  async up(db, { dryRun }) {
    const col = db.collection('incidents');
    const filter = { revision: { $exists: false } };
    if (dryRun) {
      return { wouldUpdate: await col.countDocuments(filter) };
    }

    let updated = 0;
    const cursor = col.find(filter).batchSize(500);
    let ops = [];

    for await (const doc of cursor) {
      const suggestedSev = doc.aiAnalysis?.suggestedSeverity || doc.severity || 'medium';
      const suggestedBy = doc.aiAnalysis?.source === 'gemini' ? 'ai' : 'rules';
      const sev = computeEffectiveSeverity({
        reported: null,
        type: doc.type || 'incident_report',
        suggested: suggestedSev,
        override: null,
      });

      const reportedCat = doc.category || 'other';
      const suggestedCat = doc.aiAnalysis?.suggestedCategory || null;
      const effectiveCat = computeCategory({ reported: reportedCat, suggested: suggestedCat });
      const locSource = doc.location?.source || (doc.isDemoData ? 'demo' : 'legacy');

      ops.push({
        updateOne: {
          filter: { _id: doc._id, revision: { $exists: false } },
          update: {
            $set: {
              revision: 0,
              severity: sev.severity,
              severityAssessment: {
                reported: null,
                sosFloor: sev.sosFloor,
                suggested: suggestedSev,
                suggestedBy,
                override: null,
                source: sev.source,
              },
              category: effectiveCat,
              categoryAssessment: {
                reported: reportedCat,
                suggested: suggestedCat,
                override: null,
              },
              'location.source': locSource,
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
    const col = db.collection('incidents');
    const missingRev = await col.countDocuments({ revision: { $exists: false } });
    if (missingRev > 0) throw new Error(`Migration 001 failed: ${missingRev} incidents missing revision`);
    const badSos = await col.countDocuments({ type: 'sos', severity: { $in: ['low', 'medium'] } });
    if (badSos > 0) throw new Error(`Migration 001 failed: ${badSos} SOS incidents below high`);
    return true;
  },
};
