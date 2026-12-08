const path = require('node:path');
const mongoose = require('mongoose');
const bcrypt = require('bcryptjs');
const User = require('../adapters/persistence/models/User');
const Incident = require('../adapters/persistence/models/Incident');
const IncidentVote = require('../adapters/persistence/models/IncidentVote');
const Facility = require('../adapters/persistence/models/Facility');
const Alert = require('../adapters/persistence/models/Alert');
const { isDemoOnlyDb } = require('../../scripts/is-demo-only-db');
const { IDS, DEMO_EMAILS, DEMO_PASSWORD, buildDemoData } = require('./demoData');

const isDryRun = process.argv.includes('--dry-run') || process.env.SEED_DRY_RUN === 'true';
const isReset = process.argv.includes('--reset');

async function runSeed() {
  const initialData = await buildDemoData();
  if (isDryRun) {
    console.log('[seed] Dry run: no MongoDB connection or writes will be made.');
    console.log(`[seed] Would upsert ${initialData.users.length} users: ${DEMO_EMAILS.join(', ')}`);
    console.log(`[seed] Would upsert ${initialData.facilities.length} facilities, ${initialData.incidents.length} incidents, ${initialData.votes.length} votes, and ${initialData.alerts.length} active alerts.`);
    return;
  }

  require('dotenv').config({ path: path.join(__dirname, '..', '..', '.env') });
  if (
    process.env.NODE_ENV === 'production' &&
    process.env.DEMO_MODE !== 'true' &&
    process.env.ALLOW_DEMO_SEED_IN_PRODUCTION !== 'true'
  ) {
    throw new Error('Refusing to seed privileged demo accounts in production. Set DEMO_MODE=true only for an intentional demo database.');
  }
  if (!process.env.MONGO_URI) {
    throw new Error('MONGO_URI is required. No database was connected or changed.');
  }

  await mongoose.connect(process.env.MONGO_URI);
  try {
    const db = mongoose.connection.db;
    if (isReset) {
      const demoOnly = await isDemoOnlyDb(db);
      if (!demoOnly) {
        throw new Error('Refusing --reset: database contains non-demo records (isDemoData != true).');
      }
      await Promise.all([
        User.deleteMany({}),
        Facility.deleteMany({}),
        Incident.deleteMany({}),
        IncidentVote.deleteMany({}),
        Alert.deleteMany({}),
      ]);
      console.log('[seed] Reset demo-only database.');
    }

    const passwordHash = await bcrypt.hash(DEMO_PASSWORD, 12);
    const actualUserIds = {};

    for (const fixture of initialData.users) {
      const existing = await User.findOne({ email: fixture.email });
      if (!existing) {
        await User.create({ ...fixture, password: passwordHash });
        actualUserIds[Object.entries(IDS.users).find(([, id]) => id === fixture._id)[0]] = fixture._id;
      } else {
        existing.set({ ...fixture, password: passwordHash });
        await existing.save();
        actualUserIds[Object.entries(IDS.users).find(([, id]) => id === fixture._id)[0]] = existing._id;
      }
    }

    const data = await buildDemoData({ userIds: actualUserIds });
    for (const fac of data.facilities) {
      await Facility.updateOne({ _id: fac._id }, { $set: fac }, { upsert: true });
    }
    for (const inc of data.incidents) {
      await Incident.updateOne({ _id: inc._id }, { $set: inc }, { upsert: true });
    }
    for (const v of data.votes) {
      await IncidentVote.updateOne(
        { incident: v.incident, voter: v.voter },
        { $set: v },
        { upsert: true }
      );
    }
    for (const al of data.alerts) {
      await Alert.updateOne({ _id: al._id }, { $set: al }, { upsert: true });
    }

    console.log(`[seed] Seeded ${data.users.length} users, ${data.facilities.length} facilities, ${data.incidents.length} incidents, ${data.votes.length} votes, ${data.alerts.length} alerts.`);
  } finally {
    await mongoose.disconnect();
  }
}

if (require.main === module) {
  runSeed().catch((err) => {
    console.error(`[seed] Failed: ${err.message}`);
    process.exit(1);
  });
}

module.exports = { runSeed };
