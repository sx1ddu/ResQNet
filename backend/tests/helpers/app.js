const http = require('node:http');
const { loadEnv } = require('../../src/config/env');
const { createLogger } = require('../../src/config/logger');
const { dbState } = require('../../src/config/database');
const { buildApp } = require('../../src/app');
const { createServices } = require('../../src/server');
const { createSocketServer } = require('../../src/adapters/realtime/socketServer');

const User = require('../../src/adapters/persistence/models/User');
const Session = require('../../src/adapters/persistence/models/Session');
const Incident = require('../../src/adapters/persistence/models/Incident');
const IncidentVote = require('../../src/adapters/persistence/models/IncidentVote');
const Facility = require('../../src/adapters/persistence/models/Facility');
const Alert = require('../../src/adapters/persistence/models/Alert');

function createTestApp(envOverrides = {}) {
  const config = loadEnv({
    NODE_ENV: 'test',
    CORS_ORIGINS: 'http://localhost:5173',
    JWT_ACCESS_SECRET: 'test-jwt-secret-key-at-least-32-bytes-long!',
    IP_HASH_SALT: 'test-ip-hash-salt-16ch',
    ...envOverrides,
  });
  const logger = createLogger(config);
  const models = { User, Session, Incident, IncidentVote, Facility, Alert };
  const httpServer = http.createServer();
  const io = createSocketServer(httpServer, { models, config, logger });
  const services = createServices({ config, logger, models, io });
  const app = buildApp({ config, logger, services, models, publisher: services.publisher });
  httpServer.on('request', app);
  dbState.ready = true;
  dbState.shuttingDown = false;

  return { app, httpServer, io, services, models, config };
}

module.exports = { createTestApp };
