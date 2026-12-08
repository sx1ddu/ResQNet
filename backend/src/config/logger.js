const { AsyncLocalStorage } = require('node:async_hooks');
const pino = require('pino');

const requestContext = new AsyncLocalStorage();

const REDACT_PATHS = [
  'req.headers.authorization',
  'req.headers.cookie',
  'res.headers["set-cookie"]',
  '*.password',
  '*.token',
  '*.accessToken',
  '*.refreshToken',
  '*.description',
  '*.title',
  '*.phone',
  '*.email',
  '*.reporterLocation',
  '*.location.address',
  '*.dataUrl',
  '*.apiKey',
];

function createLogger(config = {}) {
  const level = config.NODE_ENV === 'test' ? 'silent' : config.LOG_LEVEL || 'info';
  return pino({
    level,
    redact: {
      paths: REDACT_PATHS,
      censor: '[REDACTED]',
    },
    mixin() {
      const store = requestContext.getStore();
      return store ? { requestId: store.requestId, actorId: store.actorId } : {};
    },
  });
}

function withRequestContext(ctx, fn) {
  return requestContext.run(ctx, fn);
}

function setActorInContext(actorId) {
  const store = requestContext.getStore();
  if (store) store.actorId = actorId;
}

module.exports = { createLogger, withRequestContext, setActorInContext, requestContext, REDACT_PATHS };
