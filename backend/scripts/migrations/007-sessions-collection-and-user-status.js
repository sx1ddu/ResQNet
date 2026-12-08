module.exports = {
  id: '007-sessions-collection-and-user-status',
  description: 'Create sessions collection indexes and backfill users.accountStatus',
  async up(db, { dryRun }) {
    const users = db.collection('users');
    const filter = { accountStatus: { $exists: false } };
    if (dryRun) {
      return { wouldUpdateUsers: await users.countDocuments(filter) };
    }

    const res = await users.updateMany(filter, { $set: { accountStatus: 'active' } });
    const sessions = db.collection('sessions');
    await sessions.createIndex({ user: 1, status: 1 });
    await sessions.createIndex({ expiresAt: 1 }, { expireAfterSeconds: 0 });
    return { updatedUsers: res.modifiedCount };
  },
  async verify(db) {
    const missing = await db.collection('users').countDocuments({ accountStatus: { $exists: false } });
    if (missing > 0) throw new Error(`Migration 007 failed: ${missing} users missing accountStatus`);
    const indexes = await db.collection('sessions').indexes();
    const hasTtl = indexes.some((i) => i.key.expiresAt === 1 && i.expireAfterSeconds === 0);
    if (!hasTtl) throw new Error('Migration 007 failed: sessions TTL index missing');
    return true;
  },
};
