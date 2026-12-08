const rateLimit = require('express-rate-limit');
const { RateLimitError } = require('../../shared/errors');

function makeLimitHandler(message = 'Too many requests; please try again later') {
  return (req, res, next, options) => {
    const retryAfterSeconds = Math.ceil((options.windowMs || 60000) / 1000);
    res.setHeader('Retry-After', String(retryAfterSeconds));
    next(new RateLimitError('RATE_LIMITED', message, { retryAfterSeconds }));
  };
}

function createRateLimiters(config = {}) {
  const isTest = config.NODE_ENV === 'test';
  const ipMax = isTest ? 10000 : 300;
  const credIpMax = isTest ? 10000 : 20;

  const ipLimiter = rateLimit({
    windowMs: 15 * 60 * 1000,
    limit: ipMax,
    standardHeaders: true,
    legacyHeaders: false,
    handler: makeLimitHandler(),
  });

  const credentialIpLimiter = rateLimit({
    windowMs: 15 * 60 * 1000,
    limit: credIpMax,
    standardHeaders: true,
    legacyHeaders: false,
    handler: makeLimitHandler('Too many authentication attempts from this IP'),
  });

  const refreshLimiter = rateLimit({
    windowMs: 15 * 60 * 1000,
    limit: isTest ? 10000 : 30,
    standardHeaders: true,
    legacyHeaders: false,
    keyGenerator: (req) => {
      const cookie = req.cookies?.rq_rt || '';
      const sid = typeof cookie === 'string' && cookie.includes('.') ? cookie.split('.')[0] : '';
      return sid || req.ip;
    },
    handler: makeLimitHandler('Too many token refresh attempts'),
  });

  const registerGlobalLimiter = rateLimit({
    windowMs: 60 * 60 * 1000,
    limit: isTest ? 10000 : 100,
    standardHeaders: true,
    legacyHeaders: false,
    handler: makeLimitHandler('Too many registration requests; please try again later'),
  });

  return {
    ipLimiter,
    credentialIpLimiter,
    refreshLimiter,
    registerGlobalLimiter,
    makeLimitHandler,
  };
}

module.exports = { createRateLimiters };
