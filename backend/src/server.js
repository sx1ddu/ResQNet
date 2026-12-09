require('dotenv').config();
const http = require('node:http');
const mongoose = require('mongoose');

const { loadEnv } = require('./config/env');
const { createLogger } = require('./config/logger');
const { connectDatabase, disconnectDatabase, dbState, assertMigrations } = require('./config/database');
const { buildApp } = require('./app');

const User = require('./adapters/persistence/models/User');
const Session = require('./adapters/persistence/models/Session');
const Incident = require('./adapters/persistence/models/Incident');
const IncidentVote = require('./adapters/persistence/models/IncidentVote');
const Facility = require('./adapters/persistence/models/Facility');
const Alert = require('./adapters/persistence/models/Alert');

const { createIncidentRepository } = require('./adapters/persistence/incidentRepository');
const { createClassifier } = require('./adapters/ai/classifier');
const { createGridFsStorage } = require('./adapters/storage/gridFsStorage');
const { createSocketServer } = require('./adapters/realtime/socketServer');
const { createEventPublisher } = require('./adapters/realtime/eventPublisher');

const { createRateLimitService } = require('./application/shared/rateLimitService');
const { createSessionService } = require('./application/identity/sessionService');
const { createAuthService } = require('./application/identity/authService');
const { createReputationService } = require('./application/identity/reputationService');
const { createVerificationService } = require('./application/identity/verificationService');
const { createTeamQueryService } = require('./application/identity/teamQueryService');
const { createDuplicateAdvisor } = require('./application/incident/duplicateAdvisor');
const { createIncidentService } = require('./application/incident/incidentService');
const { createIncidentQueryService } = require('./application/incident/incidentQueryService');
const { createVoteService } = require('./application/incident/voteService');
const { createFacilityService } = require('./application/facility/facilityService');
const { createFacilityQueryService } = require('./application/facility/facilityQueryService');
const { createAlertService } = require('./application/alert/alertService');
const { createFileService } = require('./application/files/fileService');
const { createAiEnrichmentService } = require('./application/ai/aiEnrichmentService');
const { createClassificationService } = require('./application/ai/classificationService');
const { createAssistantService } = require('./application/assistant/assistantService');
const { presentIncident } = require('./http/presenters/incidentPresenter');
const { presentFacility } = require('./http/presenters/facilityPresenter');

// Production refuses to start until every migration in scripts/migrations has been applied
// (`npm run migrate`). Production also runs with autoIndex=false, so without migration 011 the
// unique indexes that back idempotency, one-vote-per-user and email uniqueness would be missing.
function requiredMigrationIds() {
  const { loadMigrations } = require('../scripts/migrate');
  return loadMigrations().map((m) => m.id);
}

function createServices({ config, logger, models, io = null }) {
  const repo = createIncidentRepository(models);
  const classifier = createClassifier(config, { logger });
  const storage = createGridFsStorage(() => mongoose.connection.db);
  const rateLimitService = createRateLimitService();
  const sessionService = createSessionService({ models, config, logger });
  const authService = createAuthService({ models, sessionService, rateLimitService, logger });
  const reputationService = createReputationService({ models });
  const fileService = createFileService({ storage, models, rateLimitService, config });
  const verificationService = createVerificationService({ models, fileService });
  const teamQueryService = createTeamQueryService({ models });
  const duplicateAdvisor = createDuplicateAdvisor({ repo, config, logger });

  const publisher = createEventPublisher(io, { models, logger });

  const incidentServiceHolder = {};
  const aiEnrichmentService = createAiEnrichmentService({
    models,
    classifier,
    incidentService: {
      applyEnrichment: (...args) => incidentServiceHolder.current.applyEnrichment(...args),
    },
    eventPublisher: publisher,
    config,
    logger,
  });

  const incidentService = createIncidentService({
    repo,
    models,
    classifier,
    duplicateAdvisor,
    reputationService,
    rateLimitService,
    fileService,
    aiEnrichmentService,
    config,
    logger,
  });
  incidentServiceHolder.current = incidentService;

  const incidentQueryService = createIncidentQueryService({ repo, duplicateAdvisor });
  const voteService = createVoteService({ models, repo, incidentService, rateLimitService });
  const facilityService = createFacilityService({ models });
  const facilityQueryService = createFacilityQueryService({ models });
  const alertService = createAlertService({ models });
  const classificationService = createClassificationService({ classifier, rateLimitService, aiEnrichmentService });
  const assistantService = createAssistantService({
    incidentQueryService,
    facilityQueryService,
    incidentPresenter: { present: presentIncident },
    facilityPresenter: { present: presentFacility },
    rateLimitService,
  });

  return {
    repo,
    storage,
    publisher,
    rateLimitService,
    sessionService,
    authService,
    reputationService,
    fileService,
    verificationService,
    teamQueryService,
    duplicateAdvisor,
    incidentService,
    incidentQueryService,
    voteService,
    facilityService,
    facilityQueryService,
    alertService,
    aiEnrichmentService,
    classificationService,
    assistantService,
  };
}

async function assertNoUnintendedDemoAdmins(config, models) {
  if (config.NODE_ENV === 'production' && !config.DEMO_MODE) {
    const demoPrivCount = await models.User.countDocuments({
      isDemoData: true,
      role: { $in: ['eoc', 'admin'] },
      accountStatus: { $ne: 'suspended' },
    });
    if (demoPrivCount > 0) {
      throw new Error('Refusing to start in production: active privileged demo account(s) exist while DEMO_MODE is not true.');
    }
  }
}

async function startServer() {
  let config;
  try {
    config = loadEnv(process.env);
  } catch (err) {
    console.error(err.message);
    process.exit(1);
  }

  const logger = createLogger(config);
  const models = { User, Session, Incident, IncidentVote, Facility, Alert };

  await connectDatabase(config, { logger });

  if (config.NODE_ENV === 'production') {
    await assertMigrations(requiredMigrationIds());
  }
  await assertNoUnintendedDemoAdmins(config, models);

  const httpServer = http.createServer();
  const io = createSocketServer(httpServer, { models, config, logger });
  const services = createServices({ config, logger, models, io });
  const app = buildApp({ config, logger, services, models, publisher: services.publisher });
  httpServer.on('request', app);

  await new Promise((resolve) => {
    httpServer.listen(config.PORT, resolve);
  });
  dbState.ready = true;
  logger.info({ port: config.PORT, env: config.NODE_ENV }, '[server] ResQNet API listening');

  if (config.AI_PROVIDER === 'gemini') {
    // startSweep also runs one sweep shortly after boot, so incidents left 'pending' by a restart
    // (the in-memory queue is lost) are recovered without waiting for the first 10-minute tick.
    services.aiEnrichmentService.startSweep();
  }

  let shuttingDown = false;
  async function shutdown(signal, exitCode = 0) {
    if (shuttingDown) return;
    shuttingDown = true;
    dbState.shuttingDown = true;
    logger.info({ signal }, '[server] Graceful shutdown initiated');

    httpServer.close();
    io.emit('server.restarting');
    io.close();

    const deadline = Date.now() + 10000;
    while ((dbState.inFlightCount || 0) > 0 && Date.now() < deadline) {
      await new Promise((r) => setTimeout(r, 50));
    }

    await services.aiEnrichmentService.stop();
    await disconnectDatabase();
    process.exit(exitCode);
  }

  process.on('SIGTERM', () => shutdown('SIGTERM', 0));
  process.on('SIGINT', () => shutdown('SIGINT', 0));
  process.on('unhandledRejection', (err) => {
    logger.fatal({ err }, '[server] Unhandled promise rejection');
    shutdown('unhandledRejection', 1);
  });
  process.on('uncaughtException', (err) => {
    logger.fatal({ err }, '[server] Uncaught exception');
    shutdown('uncaughtException', 1);
  });

  return { httpServer, io, app, services };
}

if (require.main === module) {
  startServer().catch((err) => {
    console.error(`[server] Fatal startup error: ${err.message}`);
    process.exit(1);
  });
}

module.exports = { createServices, startServer, assertNoUnintendedDemoAdmins };
