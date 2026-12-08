const { ORG_ROLES } = require('../../src/domain/identity/roles');

module.exports = {
  id: '008-user-verification-restructure',
  description: 'Migrate legacy verificationDocument to structured users.verification sub-document',
  async up(db, { dryRun }) {
    const users = db.collection('users');
    const filter = { 'verification.status': { $exists: false } };
    if (dryRun) {
      return { wouldUpdate: await users.countDocuments(filter) };
    }

    let updated = 0;
    const cursor = users.find(filter).batchSize(500);
    for await (const u of cursor) {
      const isOrg = ORG_ROLES.includes(u.role);
      const legacy = u.verificationDocument || {};
      const status = isOrg ? legacy.status || 'not_submitted' : 'not_required';
      const history = [];
      if (isOrg && legacy.uploadedAt) {
        history.push({ status: 'pending', note: '', by: null, at: new Date(legacy.uploadedAt) });
      }
      if (isOrg && ['approved', 'rejected'].includes(status)) {
        history.push({
          status,
          note: legacy.reviewNote || '',
          by: legacy.reviewedBy || null,
          at: legacy.reviewedAt ? new Date(legacy.reviewedAt) : new Date(),
        });
      }

      await users.updateOne(
        { _id: u._id },
        {
          $set: {
            verification: {
              status,
              document: {
                fileId: null,
                fileName: legacy.fileName || '',
                uploadedAt: legacy.uploadedAt ? new Date(legacy.uploadedAt) : undefined,
              },
              reviewedBy: isOrg ? legacy.reviewedBy || null : null,
              reviewedAt: isOrg ? legacy.reviewedAt || null : null,
              reviewNote: isOrg ? legacy.reviewNote || '' : '',
              history,
            },
          },
        }
      );
      updated += 1;
    }

    return { updated };
  },
  async verify(db) {
    const missing = await db.collection('users').countDocuments({ 'verification.status': { $exists: false } });
    if (missing > 0) throw new Error(`Migration 008 failed: ${missing} users missing verification.status`);
    return true;
  },
};
