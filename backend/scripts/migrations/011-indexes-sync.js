const User = require('../../src/adapters/persistence/models/User');
const Session = require('../../src/adapters/persistence/models/Session');
const Incident = require('../../src/adapters/persistence/models/Incident');
const IncidentVote = require('../../src/adapters/persistence/models/IncidentVote');
const Facility = require('../../src/adapters/persistence/models/Facility');
const Alert = require('../../src/adapters/persistence/models/Alert');

module.exports = {
  id: '011-indexes-sync',
  description: 'Synchronise all collection indexes and drop deprecated users.location_2dsphere',
  reRunnable: true,
  async up(db, { dryRun }) {
    if (dryRun) {
      return { wouldSyncIndexesFor: ['users', 'sessions', 'incidents', 'incident_votes', 'facilities', 'alerts'] };
    }

    const usersIndexes = await db.collection('users').indexes().catch(() => []);
    for (const idx of usersIndexes) {
      if (idx.key?.location === '2dsphere') {
        await db.collection('users').dropIndex(idx.name);
      }
    }

    await Promise.all([
      User.syncIndexes(),
      Session.syncIndexes(),
      Incident.syncIndexes(),
      IncidentVote.syncIndexes(),
      Facility.syncIndexes(),
      Alert.syncIndexes(),
    ]);
    await db.collection('uploads.files').createIndex({ 'metadata.owner': 1, uploadDate: -1 });

    return { synced: true };
  },
  async verify(db) {
    const incIdx = await db.collection('incidents').indexes();
    if (incIdx.length < 8) {
      throw new Error(`Migration 011 failed: expected >= 8 incident indexes, got ${incIdx.length}`);
    }
    return true;
  },
};
