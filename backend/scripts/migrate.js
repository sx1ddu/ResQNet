const fs = require('node:fs');
const path = require('node:path');
const os = require('node:os');
const mongoose = require('mongoose');

const LOCK_ID = 'lock';
const LOCK_TTL_MS = 30 * 60 * 1000;
const MIGRATIONS_DIR = path.join(__dirname, 'migrations');

function loadMigrations() {
  if (!fs.existsSync(MIGRATIONS_DIR)) return [];
  return fs
    .readdirSync(MIGRATIONS_DIR)
    .filter((f) => /^\d{3}-.*\.js$/.test(f))
    .sort()
    .map((file) => {
      const mod = require(path.join(MIGRATIONS_DIR, file));
      if (!mod.id || typeof mod.up !== 'function' || typeof mod.verify !== 'function') {
        throw new Error(`Invalid migration file ${file}: must export id, up, verify`);
      }
      return mod;
    });
}

async function acquireLock(db, owner) {
  const col = db.collection('migrations');
  const now = new Date();
  const staleCutoff = new Date(now.getTime() - LOCK_TTL_MS);

  await col.deleteOne({ _id: LOCK_ID, at: { $lt: staleCutoff } });
  try {
    await col.insertOne({ _id: LOCK_ID, owner, at: now });
  } catch (err) {
    if (err.code === 11000) {
      throw new Error('Migration lock is currently held by another process');
    }
    throw err;
  }
}

async function releaseLock(db) {
  await db.collection('migrations').deleteOne({ _id: LOCK_ID });
}

async function getMigrationStatus(db) {
  const all = loadMigrations();
  const appliedDocs = await db.collection('migrations').find({ _id: { $ne: LOCK_ID } }).toArray();
  const appliedMap = new Map(appliedDocs.map((d) => [d._id, d]));
  return all.map((m) => ({
    id: m.id,
    description: m.description || '',
    applied: appliedMap.has(m.id),
    appliedAt: appliedMap.get(m.id)?.appliedAt || null,
  }));
}

async function runMigrations(db, { dryRun = false, logger = console } = {}) {
  const all = loadMigrations();
  const appliedDocs = await db.collection('migrations').find({ _id: { $ne: LOCK_ID } }).toArray();
  const appliedSet = new Set(appliedDocs.map((d) => d._id));
  const pending = all.filter((m) => !appliedSet.has(m.id) || m.reRunnable);

  if (dryRun) {
    const plans = [];
    for (const m of pending) {
      const result = await m.up(db, { dryRun: true, logger });
      plans.push({ id: m.id, description: m.description, dryRun: true, result });
    }
    return plans;
  }

  const owner = `${os.hostname()}:${process.pid}`;
  await acquireLock(db, owner);
  const results = [];
  try {
    for (const m of pending) {
      logger.info?.(`[migrate] Applying ${m.id}: ${m.description || ''}`);
      const res = await m.up(db, { dryRun: false, logger });
      await m.verify(db);
      await db.collection('migrations').updateOne(
        { _id: m.id },
        { $set: { description: m.description || '', appliedAt: new Date(), lastResult: res || null } },
        { upsert: true }
      );
      results.push({ id: m.id, result: res || null });
    }
    return results;
  } finally {
    await releaseLock(db);
  }
}

async function main() {
  require('dotenv').config({ path: path.join(__dirname, '..', '.env') });
  const args = process.argv.slice(2);
  const dryRun = args.includes('--dry-run');
  const statusOnly = args.includes('--status');

  const uri = process.env.MONGO_URI;
  if (!uri) {
    console.error('[migrate] MONGO_URI is required');
    process.exit(1);
  }

  await mongoose.connect(uri);
  try {
    const db = mongoose.connection.db;
    if (statusOnly) {
      const list = await getMigrationStatus(db);
      console.table(list);
      return;
    }
    const out = await runMigrations(db, { dryRun });
    console.log(JSON.stringify(out, null, 2));
  } finally {
    await mongoose.disconnect();
  }
}

if (require.main === module) {
  main().catch((err) => {
    console.error('[migrate] Failed:', err.message);
    process.exit(1);
  });
}

module.exports = { loadMigrations, runMigrations, getMigrationStatus, acquireLock, releaseLock };
