const mongoose = require('mongoose');

const dbState = {
  connected: false,
  ready: false,
  shuttingDown: false,
  lastError: null,
};

let listenersRegistered = false;

async function connectDatabase(config, { logger = console, maxRetries } = {}) {
  mongoose.set('bufferCommands', false);
  if (config.NODE_ENV === 'production') {
    mongoose.set('autoIndex', false);
  }

  if (!listenersRegistered) {
    listenersRegistered = true;
    mongoose.connection.on('connected', () => {
      dbState.connected = true;
      dbState.lastError = null;
    });
    mongoose.connection.on('reconnected', () => {
      dbState.connected = true;
      dbState.lastError = null;
      logger.info?.('[db] MongoDB reconnected');
    });
    mongoose.connection.on('disconnected', () => {
      dbState.connected = false;
      logger.warn?.('[db] MongoDB disconnected');
    });
    mongoose.connection.on('error', (err) => {
      dbState.lastError = err?.message || 'MongoDB connection error';
      logger.error?.({ err }, '[db] MongoDB error');
    });
  }

  if (!config.MONGO_URI) {
    // Fail fast instead of starting an API that can only ever answer 503.
    throw new Error(
      'MONGO_URI is not set. Copy backend/.env.example to backend/.env and set MONGO_URI to a running ' +
        'MongoDB instance (for example mongodb://127.0.0.1:27017/resqnet or a MongoDB Atlas connection string).'
    );
  }

  const attempts = maxRetries ?? (config.NODE_ENV === 'production' ? 5 : 3);
  let delayMs = 1000;

  for (let attempt = 1; attempt <= attempts; attempt += 1) {
    try {
      await mongoose.connect(config.MONGO_URI, {
        serverSelectionTimeoutMS: 5000,
      });
      dbState.connected = true;
      dbState.lastError = null;
      logger.info?.(`[db] MongoDB connected (${mongoose.connection.host})`);
      return true;
    } catch (err) {
      dbState.connected = false;
      dbState.lastError = err.message;
      logger.error?.({ attempt, attempts, err: err.message }, '[db] MongoDB connection attempt failed');
      if (attempt < attempts) {
        await new Promise((r) => setTimeout(r, delayMs));
        delayMs = Math.min(delayMs * 2, 16000);
      } else {
        const hint = new Error(
          `Could not connect to MongoDB after ${attempts} attempt(s): ${err.message}. ` +
            'Check that MongoDB is running and that MONGO_URI in backend/.env is correct ' +
            '(a local server needs e.g. `mongod --dbpath <dir>`, Atlas needs your IP on the access list).'
        );
        hint.cause = err;
        throw hint;
      }
    }
  }
  return false;
}

async function disconnectDatabase() {
  if (mongoose.connection.readyState !== 0) {
    await mongoose.disconnect();
  }
  dbState.connected = false;
}

function isDatabaseConnected() {
  return mongoose.connection.readyState === 1;
}

async function assertMigrations(requiredIds = [], db = mongoose.connection.db) {
  if (!requiredIds || requiredIds.length === 0) return true;
  if (!db) {
    throw new Error('Cannot verify migrations: database not connected');
  }
  const applied = await db
    .collection('migrations')
    .find({ _id: { $in: requiredIds } })
    .project({ _id: 1 })
    .toArray();
  const appliedSet = new Set(applied.map((d) => d._id));
  const missing = requiredIds.filter((id) => !appliedSet.has(id));
  if (missing.length > 0) {
    throw new Error(`Missing required database migrations: ${missing.join(', ')}`);
  }
  return true;
}

module.exports = {
  dbState,
  connectDatabase,
  disconnectDatabase,
  isDatabaseConnected,
  assertMigrations,
};
