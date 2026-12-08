const {
  ConflictError,
  ValidationError,
  AuthorizationError,
  NotFoundError,
} = require('../../shared/errors');

function mapDomainError(err) {
  switch (err.kind) {
    case 'validation':
      return new ValidationError(err.code, err.message, { details: err.details, cause: err });
    case 'forbidden':
      return new AuthorizationError(err.code, err.message, { details: err.details, cause: err });
    case 'not_found':
      return new NotFoundError(err.code, err.message, { details: err.details, cause: err });
    case 'conflict':
    default:
      return new ConflictError(err.code, err.message, { details: err.details, cause: err });
  }
}

module.exports = { mapDomainError };
