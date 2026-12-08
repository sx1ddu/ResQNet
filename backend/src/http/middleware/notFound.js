const { NotFoundError } = require('../../shared/errors');

function notFoundMiddleware(req, _res, next) {
  next(new NotFoundError('ROUTE_NOT_FOUND', `Route not found: ${req.method} ${req.originalUrl}`));
}

module.exports = { notFoundMiddleware };
