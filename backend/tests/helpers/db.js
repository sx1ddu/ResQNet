const mongoose = require('mongoose');
const { MongoMemoryReplSet } = require('mongodb-memory-server');

let replSet = null;

async function startTestDb() {
  replSet = await MongoMemoryReplSet.create({
    replSet: { count: 1, storageEngine: 'wiredTiger' },
  });
  const uri = replSet.getUri();
  mongoose.set('bufferCommands', false);
  await mongoose.connect(uri);
  return uri;
}

async function stopTestDb() {
  if (mongoose.connection.readyState !== 0) {
    await mongoose.disconnect();
  }
  if (replSet) {
    await replSet.stop();
    replSet = null;
  }
}

async function clearTestDb() {
  const cols = Object.values(mongoose.connection.collections);
  await Promise.all(cols.map((c) => c.deleteMany({})));
}

async function syncAllIndexes() {
  const User = require('../../src/adapters/persistence/models/User');
  const Session = require('../../src/adapters/persistence/models/Session');
  const Incident = require('../../src/adapters/persistence/models/Incident');
  const IncidentVote = require('../../src/adapters/persistence/models/IncidentVote');
  const Facility = require('../../src/adapters/persistence/models/Facility');
  const Alert = require('../../src/adapters/persistence/models/Alert');

  await Promise.all([
    User.syncIndexes(),
    Session.syncIndexes(),
    Incident.syncIndexes(),
    IncidentVote.syncIndexes(),
    Facility.syncIndexes(),
    Alert.syncIndexes(),
  ]);
}

module.exports = { startTestDb, stopTestDb, clearTestDb, syncAllIndexes };
