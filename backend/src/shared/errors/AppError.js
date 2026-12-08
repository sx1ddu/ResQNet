class AppError extends Error {
  constructor(code, message, { status = 500, details = undefined, expose = true, cause = undefined, retryAfterSeconds = undefined } = {}) {
    super(message, cause ? { cause } : undefined);
    this.name = this.constructor.name;
    this.code = code;
    this.status = status;
    this.details = details;
    this.expose = expose;
    this.retryAfterSeconds = retryAfterSeconds;
  }
}

class ValidationError extends AppError {
  constructor(code = 'VALIDATION_FAILED', message = 'Request validation failed', opts = {}) {
    super(code, message, { status: 400, expose: true, ...opts });
  }
}

class AuthenticationError extends AppError {
  constructor(code = 'AUTHENTICATION_REQUIRED', message = 'Authentication required', opts = {}) {
    super(code, message, { status: 401, expose: true, ...opts });
  }
}

class AuthorizationError extends AppError {
  constructor(code = 'FORBIDDEN', message = 'You do not have permission to perform this action', opts = {}) {
    super(code, message, { status: 403, expose: true, ...opts });
  }
}

class NotFoundError extends AppError {
  constructor(code = 'NOT_FOUND', message = 'Requested resource was not found', opts = {}) {
    super(code, message, { status: 404, expose: true, ...opts });
  }
}

class ConflictError extends AppError {
  constructor(code = 'CONFLICT', message = 'The operation conflicts with the current resource state', opts = {}) {
    super(code, message, { status: 409, expose: true, ...opts });
  }
}

class RateLimitError extends AppError {
  constructor(code = 'RATE_LIMITED', message = 'Too many requests; please try again later', opts = {}) {
    super(code, message, { status: 429, expose: true, ...opts });
  }
}

class ExternalServiceError extends AppError {
  constructor(code = 'EXTERNAL_SERVICE_ERROR', message = 'External service unavailable', opts = {}) {
    super(code, message, { status: 503, expose: false, ...opts });
  }
}

class DatabaseUnavailableError extends AppError {
  constructor(code = 'DATABASE_UNAVAILABLE', message = 'Database is temporarily unavailable', opts = {}) {
    super(code, message, { status: 503, expose: false, retryAfterSeconds: 5, ...opts });
  }
}

module.exports = {
  AppError,
  ValidationError,
  AuthenticationError,
  AuthorizationError,
  NotFoundError,
  ConflictError,
  RateLimitError,
  ExternalServiceError,
  DatabaseUnavailableError,
};
