const { ZodError } = require('zod');
const {
  AppError,
  DomainError,
  ValidationError,
  NotFoundError,
  ConflictError,
  DatabaseUnavailableError,
} = require('../../shared/errors');
const { mapDomainError } = require('../errors/mapDomainError');

const GENERIC_MESSAGES = {
  400: 'Invalid request',
  401: 'Authentication required',
  403: 'Forbidden',
  404: 'Resource not found',
  409: 'Request conflicts with current state',
  413: 'Payload too large',
  422: 'Unprocessable entity',
  429: 'Too many requests',
  500: 'Internal server error',
  503: 'Service temporarily unavailable',
};

const DUPLICATE_INDEX_CODES = {
  email: 'EMAIL_UNAVAILABLE',
  managedBy: 'FACILITY_EXISTS',
  idempotencyKey: 'DUPLICATE_IDEMPOTENCY_KEY',
  incident_1_voter_1: 'DUPLICATE_VOTE',
};

function mapDuplicateKeyError(err) {
  const msg = String(err.message || '');
  const keyPattern = err.keyPattern || {};
  for (const [key, code] of Object.entries(DUPLICATE_INDEX_CODES)) {
    if (key in keyPattern || msg.includes(key)) {
      return new ConflictError(code, 'A conflicting record already exists', { cause: err });
    }
  }
  return new ConflictError('CONFLICT', 'A conflicting record already exists', { cause: err });
}

const DATABASE_ERROR_NAMES = new Set([
  'MongoServerSelectionError',
  'MongoNetworkError',
  'MongoNetworkTimeoutError',
  'MongoNotConnectedError',
  'MongoTopologyClosedError',
  'MongoPoolClearedError',
  'MongoServerClosedError',
  'MongoExpiredSessionError',
]);

function isDatabaseError(err) {
  const name = err?.name || '';
  const msg = String(err?.message || '');
  return (
    DATABASE_ERROR_NAMES.has(name) ||
    (name === 'MongooseError' && msg.includes('buffering timed out')) ||
    // bufferCommands=false: Mongoose refuses queries while disconnected (e.g. Mongo not started yet)
    (name === 'MongooseError' && msg.includes('before initial connection is complete')) ||
    msg.includes('Client must be connected before running operations') ||
    msg.includes('Topology is closed')
  );
}

function normaliseError(err) {
  if (err instanceof AppError) return err;
  if (err instanceof DomainError) return mapDomainError(err);

  if (err?.type === 'entity.parse.failed') {
    return new ValidationError('INVALID_JSON', 'Malformed JSON request body', { cause: err });
  }
  if (err?.type === 'entity.too.large' || err?.code === 'LIMIT_FILE_SIZE') {
    return new ValidationError('PAYLOAD_TOO_LARGE', 'Request payload exceeds the maximum allowed size', {
      status: 413,
      cause: err,
    });
  }
  if (err?.code === 'LIMIT_UNEXPECTED_FILE' || err?.code === 'LIMIT_FILE_COUNT' || err?.code === 'LIMIT_FIELD_COUNT') {
    return new ValidationError('INVALID_UPLOAD', 'Invalid multipart upload parameters', { cause: err });
  }
  if (err instanceof ZodError || err?.name === 'ZodError') {
    const fields = (err.issues || []).map((issue) => ({
      path: issue.path.join('.'),
      message: issue.message,
      code: issue.code,
    }));
    return new ValidationError('VALIDATION_FAILED', 'Request validation failed', {
      details: { fields },
      cause: err,
    });
  }
  if (err?.name === 'CastError') {
    return new NotFoundError('RESOURCE_NOT_FOUND', 'Requested resource was not found', { cause: err });
  }
  if (err?.name === 'ValidationError') {
    return new AppError('INTERNAL_ERROR', 'Internal server error', {
      status: 500,
      expose: false,
      cause: err,
    });
  }
  if (err?.code === 11000 || err?.cause?.code === 11000) {
    return mapDuplicateKeyError(err?.code === 11000 ? err : err.cause);
  }
  if (isDatabaseError(err)) {
    return new DatabaseUnavailableError('DATABASE_UNAVAILABLE', 'Database is temporarily unavailable', { cause: err });
  }

  return new AppError('INTERNAL_ERROR', 'Internal server error', {
    status: 500,
    expose: false,
    cause: err,
  });
}

function createErrorHandler({ logger, config = {} } = {}) {
  return function errorHandler(err, req, res, _next) {
    const e = normaliseError(err);
    const requestId = req.requestId || 'unknown';

    if (logger) {
      if (e.status >= 500) {
        logger.error({ err, requestId, route: req.originalUrl, actorId: req.actor?.id }, e.code);
      } else if (e.status === 401 || e.status === 403) {
        logger.info({ requestId, route: req.originalUrl, actorId: req.actor?.id, code: e.code }, e.code);
      } else {
        logger.debug({ requestId, route: req.originalUrl, code: e.code }, e.code);
      }
    }

    if (e.retryAfterSeconds) {
      res.setHeader('Retry-After', String(e.retryAfterSeconds));
    }

    const message = e.expose ? e.message : GENERIC_MESSAGES[e.status] || GENERIC_MESSAGES[500];

    // Legacy compatibility envelope on /api/* (excluding /api/v1/*)
    if (!req.originalUrl.startsWith('/api/v1')) {
      return res.status(e.status).json({
        success: false,
        code: e.code,
        message,
        requestId,
      });
    }

    const body = {
      error: {
        code: e.code,
        message,
        requestId,
      },
    };
    if (e.expose && e.details !== undefined) {
      body.error.details = e.details;
    }
    if (config.NODE_ENV === 'development' && config.EXPOSE_ERROR_DEBUG === true && err?.message) {
      body.error.debug = err.message;
    }

    return res.status(e.status).json(body);
  };
}

module.exports = { createErrorHandler, normaliseError, isDatabaseError, GENERIC_MESSAGES };
