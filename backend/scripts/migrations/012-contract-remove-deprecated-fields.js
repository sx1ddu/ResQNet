module.exports = {
  id: '012-contract-remove-deprecated-fields',
  description: 'Contract phase: unset deprecated legacy fields from incidents and users',
  async up(db, { dryRun }) {
    const incidents = db.collection('incidents');
    const users = db.collection('users');
    if (dryRun) {
      return {
        wouldCleanIncidents: await incidents.countDocuments({
          $or: [{ crowdVotes: { $exists: true } }, { imageUrl: { $exists: true } }],
        }),
        wouldCleanUsers: await users.countDocuments({
          $or: [
            { verificationDocument: { $exists: true } },
            { refreshTokenHash: { $exists: true } },
            { location: { $exists: true } },
            { safetyStatus: { $exists: true } },
          ],
        }),
      };
    }

    const incRes = await incidents.updateMany(
      {},
      {
        $unset: {
          crowdVotes: '',
          imageUrl: '',
          'aiAnalysis.suggestedResources': '',
          'aiAnalysis.recommendedResources': '',
          'aiAnalysis.etaMinutes': '',
        },
      }
    );

    const userRes = await users.updateMany(
      {},
      {
        $unset: {
          verificationDocument: '',
          refreshTokenHash: '',
          location: '',
          safetyStatus: '',
        },
      }
    );

    return { modifiedIncidents: incRes.modifiedCount, modifiedUsers: userRes.modifiedCount };
  },
  async verify(db) {
    const leftover = await db.collection('users').countDocuments({ refreshTokenHash: { $exists: true } });
    if (leftover > 0) throw new Error('Migration 012 failed: refreshTokenHash still present');
    return true;
  },
};
