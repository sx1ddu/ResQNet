const express = require('express');
const cors = require('cors');
const helmet = require('helmet');
const cookieParser = require('cookie-parser');
const pinoHttp = require('pino-http');

const { createCorsOptions } = require('./config/cors');
const { createRateLimiters } = require('./http/middleware/rateLimiters');
const { requestIdMiddleware } = require('./http/middleware/requestId');
const { createOriginCheck } = require('./http/middleware/originCheck');
const { createAuthenticate } = require('./http/middleware/authenticate');
const { notFoundMiddleware } = require('./http/middleware/notFound');
const { createErrorHandler } = require('./http/middleware/errorHandler');
const { createV1Router } = require('./http/routes/v1');
const { createLegacyRouter } = require('./http/routes/legacy');

const { createHealthController } = require('./http/controllers/health.controller');
const { createAuthController } = require('./http/controllers/auth.controller');
const { createIncidentsController } = require('./http/controllers/incidents.controller');
const { createFacilitiesController } = require('./http/controllers/facilities.controller');
const { createVerificationController } = require('./http/controllers/verification.controller');
const { createFilesController } = require('./http/controllers/files.controller');
const { createAlertsController } = require('./http/controllers/alerts.controller');
const { createAiController } = require('./http/controllers/ai.controller');
const { createTeamsController } = require('./http/controllers/teams.controller');

const { dbState } = require('./config/database');

function buildApp({ config, logger, services, models, publisher }) {
  const app = express();

  app.disable('x-powered-by');
  app.set('trust proxy', config.TRUST_PROXY);
  app.set('query parser', 'simple');

  // 1. Request ID + AsyncLocalStorage context
  app.use(requestIdMiddleware);

  // 2. Security headers + CORS
  app.use(helmet());
  app.use(cors(createCorsOptions(config)));

  // 3. Track in-flight requests for graceful shutdown drain
  if (!dbState.inFlightCount) dbState.inFlightCount = 0;
  app.use((req, res, next) => {
    dbState.inFlightCount += 1;
    let decremented = false;
    const dec = () => {
      if (!decremented) {
        decremented = true;
        dbState.inFlightCount = Math.max(0, dbState.inFlightCount - 1);
      }
    };
    res.on('finish', dec);
    res.on('close', dec);
    next();
  });

  // 4. Demo mode visibility header
  if (config.DEMO_MODE) {
    app.use((_req, res, next) => {
      res.setHeader('X-ResQNet-Demo', 'true');
      next();
    });
  }

  // 5. Rate limiters before body parsers
  const rateLimiters = createRateLimiters(config);
  // Applies to /api/v1 and the legacy /api compatibility routes alike (the legacy routes
  // were previously not rate limited at all).
  app.use('/api', rateLimiters.ipLimiter);

  // 6. Structured HTTP request logging
  if (config.NODE_ENV !== 'test' && logger) {
    app.use(
      pinoHttp({
        logger,
        genReqId: (req) => req.requestId,
        customProps: (req) => ({
          requestId: req.requestId,
          actorId: req.actor?.id || null,
          actorRole: req.actor?.role || null,
        }),
      })
    );
  }

  // 7. Bounded JSON parser (32 kb default; /incidents overrides to 64 kb) & cookies
  app.use(express.json({ limit: '32kb' }));
  app.use(cookieParser());

  const { authenticate, optionalAuthenticate } = createAuthenticate({ models, config });
  const originCheck = createOriginCheck(config);

  const deps = {
    config,
    authenticate,
    optionalAuthenticate,
    originCheck,
    rateLimiters,
    publisher,
    healthController: createHealthController({ config }),
    authController: createAuthController({
      authService: services.authService,
      sessionService: services.sessionService,
      publisher,
      config,
    }),
    incidentsController: createIncidentsController({
      incidentService: services.incidentService,
      incidentQueryService: services.incidentQueryService,
      voteService: services.voteService,
      publisher,
    }),
    facilitiesController: createFacilitiesController({
      facilityService: services.facilityService,
      facilityQueryService: services.facilityQueryService,
      publisher,
    }),
    verificationController: createVerificationController({
      verificationService: services.verificationService,
      fileService: services.fileService,
      publisher,
    }),
    filesController: createFilesController({ fileService: services.fileService }),
    alertsController: createAlertsController({ alertService: services.alertService, publisher }),
    aiController: createAiController({
      classificationService: services.classificationService,
      assistantService: services.assistantService,
    }),
    teamsController: createTeamsController({ teamQueryService: services.teamQueryService }),
  };

  app.get('/', (_req, res) => {
    res.json({
      data: { name: 'ResQNet API', version: 'v1', health: '/api/v1/health/live' },
    });
  });

  app.use('/api/v1', createV1Router(deps));
  app.use('/api', createLegacyRouter({ ...services, ...deps }));

  app.use(notFoundMiddleware);
  app.use(createErrorHandler({ logger, config }));

  return app;
}

module.exports = { buildApp };
