const { assertCan } = require('../../domain/identity/permissions');
const { mapDomainError } = require('../errors/mapDomainError');
const { DomainError } = require('../../shared/errors');

function requirePermission(action) {
  return (req, _res, next) => {
    try {
      assertCan(req.actor, action);
      next();
    } catch (err) {
      next(err instanceof DomainError ? mapDomainError(err) : err);
    }
  };
}

module.exports = { requirePermission };
