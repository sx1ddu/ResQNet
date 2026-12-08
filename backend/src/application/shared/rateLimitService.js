const { RateLimitError } = require('../../shared/errors');

function createRateLimitService() {
  const buckets = new Map();
  const accountFailures = new Map();

  function checkLimit(key, max, windowMs) {
    const now = Date.now();
    const cutoff = now - windowMs;
    const entries = (buckets.get(key) || []).filter((t) => t > cutoff);
    if (entries.length >= max) {
      const oldest = entries[0];
      const retryAfterSeconds = Math.max(1, Math.ceil((oldest + windowMs - now) / 1000));
      buckets.set(key, entries);
      throw new RateLimitError('RATE_LIMITED', 'Rate limit exceeded for this operation', {
        retryAfterSeconds,
      });
    }
    entries.push(now);
    buckets.set(key, entries);
  }

  function assertAccountLoginAllowed(email) {
    const now = Date.now();
    const key = String(email || '').toLowerCase();
    const rec = accountFailures.get(key);
    if (!rec) return;
    if (now - rec.windowStart > 15 * 60 * 1000) {
      accountFailures.delete(key);
      return;
    }
    if (rec.lockedUntil && now < rec.lockedUntil) {
      const retryAfterSeconds = Math.max(1, Math.ceil((rec.lockedUntil - now) / 1000));
      throw new RateLimitError('RATE_LIMITED', 'Too many failed login attempts for this account', {
        retryAfterSeconds,
      });
    }
  }

  function recordLoginFailure(email) {
    const now = Date.now();
    const key = String(email || '').toLowerCase();
    const prev = accountFailures.get(key);
    if (!prev || now - prev.windowStart > 15 * 60 * 1000) {
      accountFailures.set(key, { count: 1, windowStart: now, lockedUntil: 0 });
      return;
    }
    const count = prev.count + 1;
    let lockedUntil = prev.lockedUntil || 0;
    if (count >= 5) {
      const delayMs = Math.min(15 * 60 * 1000, 1000 * 2 ** (count - 5));
      lockedUntil = now + delayMs;
    }
    accountFailures.set(key, { count, windowStart: prev.windowStart, lockedUntil });
  }

  function clearLoginFailures(email) {
    accountFailures.delete(String(email || '').toLowerCase());
  }

  function clearAll() {
    buckets.clear();
    accountFailures.clear();
  }

  return {
    checkLimit,
    assertAccountLoginAllowed,
    recordLoginFailure,
    clearLoginFailures,
    clearAll,
  };
}

module.exports = { createRateLimitService };
