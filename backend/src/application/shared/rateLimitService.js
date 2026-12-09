const { RateLimitError } = require('../../shared/errors');

function createRateLimitService() {
  const buckets = new Map();
  const accountFailures = new Map();

  // Buckets are keyed per user and operation; without pruning, keys of idle users would
  // accumulate for the lifetime of the process. Prune expired timestamps every few minutes.
  let lastPrune = Date.now();
  const PRUNE_EVERY_MS = 5 * 60 * 1000;
  const MAX_WINDOW_MS = 24 * 60 * 60 * 1000;
  function pruneIfDue(now) {
    if (now - lastPrune < PRUNE_EVERY_MS) return;
    lastPrune = now;
    for (const [k, entries] of buckets) {
      const newest = entries[entries.length - 1];
      if (!newest || now - newest > MAX_WINDOW_MS) buckets.delete(k);
    }
    for (const [k, tokens] of countedTokens) {
      for (const [t, at] of tokens) if (now - at > MAX_WINDOW_MS) tokens.delete(t);
      if (tokens.size === 0) countedTokens.delete(k);
    }
    for (const [k, rec] of accountFailures) {
      if (now - rec.windowStart > 15 * 60 * 1000 && (!rec.lockedUntil || now > rec.lockedUntil)) {
        accountFailures.delete(k);
      }
    }
  }

  // Tokens already counted per bucket (e.g. idempotency keys): retries of the same logical
  // request must not consume quota, otherwise a client retrying after a network error is
  // answered 429 instead of receiving its original incident.
  const countedTokens = new Map();

  function checkLimit(key, max, windowMs, { token } = {}) {
    const now = Date.now();
    pruneIfDue(now);
    const cutoff = now - windowMs;
    if (token) {
      const seen = countedTokens.get(key);
      const at = seen?.get(token);
      if (at && at > cutoff) return;
    }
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
    if (token) {
      if (!countedTokens.has(key)) countedTokens.set(key, new Map());
      countedTokens.get(key).set(token, now);
    }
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
    countedTokens.clear();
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
