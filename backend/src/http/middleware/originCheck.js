const { AuthorizationError } = require('../../shared/errors');
const { isAllowedOrigin } = require('../../config/cors');

function createOriginCheck(config) {
  const allowed = config.CORS_ORIGINS || [];
  return function originCheck(req, _res, next) {
    const origin = req.get('Origin');
    if (!origin || !isAllowedOrigin(origin, allowed)) {
      return next(new AuthorizationError('ORIGIN_NOT_ALLOWED', 'Origin is not in the CORS allow-list'));
    }
    return next();
  };
}

module.exports = { createOriginCheck };
