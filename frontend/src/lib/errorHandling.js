export class ApiError extends Error {
  constructor({ status = 0, code = 'UNKNOWN_ERROR', message = 'Request failed', details = null, requestId = null, isNetwork = false }) {
    super(message);
    this.name = 'ApiError';
    this.status = status;
    this.code = code;
    this.details = details;
    this.requestId = requestId;
    this.isNetwork = isNetwork;
  }
}

const MESSAGES = {
  INVALID_CREDENTIALS: 'Incorrect email or password.',
  SESSION_REVOKED: 'Your session expired or was revoked. Please sign in again.',
  TOKEN_EXPIRED: 'Session expired. Refreshing…',
  ACCOUNT_SUSPENDED: 'This account has been suspended.',
  STALE_REVISION: 'This record was updated elsewhere. Review the latest state and try again.',
  ALREADY_ASSIGNED: 'Another rescue team has already claimed this incident.',
  ASSIGNMENT_LIMIT_REACHED: 'You have reached the maximum number of active assignments.',
  CAPACITY_EXCEEDED: 'Occupancy exceeds facility capacity limits.',
  FACILITY_CLOSED: 'This facility is closed and cannot accept new admissions.',
  DATABASE_UNAVAILABLE: 'Server database is temporarily unavailable. Your session is preserved.',
  SERVICE_NOT_READY: 'Service is starting up. Retrying shortly…',
  RATE_LIMITED: 'Too many requests. Please wait a moment and try again.',
  VALIDATION_FAILED: 'Please check the highlighted fields.',
};

export function messageFor(code, fallback) {
  return MESSAGES[code] || fallback || 'Something went wrong.';
}

export function isRetryable(err) {
  if (!err) return false;
  return Boolean(err.isNetwork || (err.status >= 500 && err.status < 600));
}

export function normaliseApiError(err) {
  if (err instanceof ApiError) return err;
  if (!err?.response) {
    return new ApiError({
      status: 0,
      code: 'NETWORK_ERROR',
      message: err?.message || 'Unable to reach the server.',
      isNetwork: true,
    });
  }
  const status = err.response.status;
  const payload = err.response.data;
  const e = payload?.error || {};
  const code = e.code || payload?.code || `HTTP_${status}`;
  const message = e.message || payload?.message || messageFor(code);
  return new ApiError({
    status,
    code,
    message,
    details: e.details || null,
    requestId: e.requestId || payload?.requestId || err.response.headers?.['x-request-id'] || null,
    isNetwork: false,
  });
}
