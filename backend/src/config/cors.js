function isAllowedOrigin(origin, allowedOrigins = []) {
  if (!origin) return false;
  return allowedOrigins.includes(origin);
}

function createCorsOptions(config) {
  const allowed = config.CORS_ORIGINS || [];
  return {
    origin(origin, callback) {
      // Allow non-browser requests with no Origin header (e.g. curl, health probes, server-to-server)
      // Cookie endpoints enforce explicit Origin header separately via originCheck middleware.
      if (!origin) return callback(null, true);
      if (isAllowedOrigin(origin, allowed)) return callback(null, true);
      return callback(null, false);
    },
    credentials: true,
    methods: ['GET', 'POST', 'PUT', 'PATCH', 'DELETE', 'OPTIONS'],
    allowedHeaders: ['Content-Type', 'Authorization', 'Idempotency-Key', 'X-Request-Id'],
    exposedHeaders: ['X-Request-Id', 'Idempotent-Replayed', 'X-ResQNet-Demo', 'Retry-After'],
  };
}

module.exports = { isAllowedOrigin, createCorsOptions };
