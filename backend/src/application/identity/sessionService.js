const crypto = require('node:crypto');
const jwt = require('jsonwebtoken');
const { AuthenticationError, AuthorizationError, ConflictError, NotFoundError } = require('../../shared/errors');

const SLIDING_MS = 7 * 24 * 60 * 60 * 1000;
const ABSOLUTE_MS = 30 * 24 * 60 * 60 * 1000;
const GRACE_WINDOW_MS = 20 * 1000;
const MAX_ACTIVE_SESSIONS = 20;

function sha256(str) {
  return crypto.createHash('sha256').update(str).digest('hex');
}

function hashIp(ip, salt = '') {
  if (!ip) return '';
  return crypto.createHash('sha256').update(`${ip}:${salt}`).digest('hex').slice(0, 32);
}

function parseRefreshCookie(val) {
  if (typeof val !== 'string') return null;
  const parts = val.split('.');
  if (parts.length !== 2 || !parts[0] || !parts[1]) return null;
  return { sid: parts[0], secret: parts[1] };
}

function createSessionService({ models, config, logger = console, clock = () => new Date() }) {
  const { Session, User } = models;

  function signAccessToken(user, sid) {
    return jwt.sign(
      {
        sub: String(user._id || user.id),
        sid,
        role: user.role,
      },
      config.JWT_ACCESS_SECRET,
      {
        algorithm: 'HS256',
        issuer: 'resqnet',
        audience: 'resqnet-api',
        expiresIn: config.JWT_ACCESS_EXPIRES || '15m',
      }
    );
  }

  async function enforceSessionCap(userId) {
    const active = await Session.find({ user: userId, status: 'active' })
      .sort({ lastUsedAt: 1, createdAt: 1 })
      .select('_id')
      .lean();
    if (active.length < MAX_ACTIVE_SESSIONS) return [];
    const overflow = active.length - MAX_ACTIVE_SESSIONS + 1;
    const toRevoke = active.slice(0, overflow).map((s) => s._id);
    await Session.updateMany(
      { _id: { $in: toRevoke }, status: 'active' },
      { $set: { status: 'revoked', revokedReason: 'evicted' } }
    );
    return toRevoke;
  }

  async function create(user, meta = {}) {
    const now = clock();
    const userId = user._id || user.id;
    const evictedSids = await enforceSessionCap(userId);

    const sid = crypto.randomBytes(16).toString('base64url');
    const secret = crypto.randomBytes(32).toString('base64url');
    const expiresAt = new Date(now.getTime() + SLIDING_MS);
    const absoluteExpiresAt = new Date(now.getTime() + ABSOLUTE_MS);

    await Session.create({
      _id: sid,
      user: userId,
      tokenHash: sha256(secret),
      previousTokenHash: null,
      rotatedAt: null,
      status: 'active',
      revokedReason: null,
      createdAt: now,
      lastUsedAt: now,
      expiresAt,
      absoluteExpiresAt,
      userAgent: String(meta.userAgent || '').slice(0, 200),
      ipHash: hashIp(meta.ip, config.IP_HASH_SALT),
    });

    const accessToken = signAccessToken(user, sid);
    const events = evictedSids.map((evSid) => ({
      type: 'session.revoked',
      resource: 'session',
      id: evSid,
      sid: evSid,
      userId: String(userId),
      reason: 'evicted',
    }));

    return {
      result: {
        sid,
        accessToken,
        refreshCookie: `${sid}.${secret}`,
        expiresAt,
      },
      events,
    };
  }

  async function rotate(cookieValue, meta = {}) {
    const parsed = parseRefreshCookie(cookieValue);
    if (!parsed) {
      throw new AuthenticationError('REFRESH_INVALID', 'Invalid refresh token');
    }
    const { sid, secret } = parsed;
    const h = sha256(secret);
    const now = clock();

    const s = await Session.findById(sid).lean();
    if (!s || s.status !== 'active' || new Date(s.expiresAt) <= now || new Date(s.absoluteExpiresAt) <= now) {
      throw new AuthenticationError('REFRESH_INVALID', 'Refresh session is invalid or expired');
    }

    if (h === s.tokenHash) {
      const newSecret = crypto.randomBytes(32).toString('base64url');
      const newHash = sha256(newSecret);
      const nextExpiry = new Date(Math.min(now.getTime() + SLIDING_MS, new Date(s.absoluteExpiresAt).getTime()));

      const updated = await Session.findOneAndUpdate(
        { _id: sid, tokenHash: h, status: 'active' },
        {
          $set: {
            tokenHash: newHash,
            previousTokenHash: h,
            rotatedAt: now,
            lastUsedAt: now,
            expiresAt: nextExpiry,
            userAgent: meta.userAgent ? String(meta.userAgent).slice(0, 200) : s.userAgent,
          },
        },
        { returnDocument: 'after' }
      ).lean();

      if (!updated) {
        throw new ConflictError('REFRESH_RACE', 'Concurrent refresh in progress; retry briefly');
      }

      const user = await User.findById(s.user)
        .select('name email role accountStatus verification.status organizationName phone createdAt')
        .lean();

      if (!user || user.accountStatus !== 'active') {
        await Session.updateOne(
          { _id: sid, status: 'active' },
          { $set: { status: 'revoked', revokedReason: 'suspended' } }
        );
        throw new AuthenticationError('SESSION_REVOKED', 'Account is inactive or suspended');
      }

      const accessToken = signAccessToken(user, sid);
      return {
        result: {
          sid,
          user,
          accessToken,
          refreshCookie: `${sid}.${newSecret}`,
          expiresAt: nextExpiry,
        },
        events: [],
      };
    }

    if (s.previousTokenHash && h === s.previousTokenHash && s.rotatedAt && now.getTime() - new Date(s.rotatedAt).getTime() <= GRACE_WINDOW_MS) {
      throw new ConflictError('REFRESH_RACE', 'Refresh already rotated by a concurrent tab; retry');
    }

    // Reuse outside grace window -> theft/replay detected!
    await Session.updateOne(
      { _id: sid, status: 'active' },
      { $set: { status: 'revoked', revokedReason: 'reuse_detected' } }
    );
    logger.warn?.({ event: 'refresh_reuse_detected', userId: String(s.user), sid }, 'refresh_reuse_detected');

    return {
      reuseDetected: true,
      sid,
      userId: String(s.user),
      events: [
        {
          type: 'session.revoked',
          resource: 'session',
          id: sid,
          sid,
          userId: String(s.user),
          reason: 'reuse_detected',
        },
      ],
    };
  }

  async function revoke(sid, actor, reason = 'logout') {
    const s = await Session.findById(sid).lean();
    if (!s) {
      throw new NotFoundError('SESSION_NOT_FOUND', 'Session not found');
    }
    if (actor && String(s.user) !== String(actor.id)) {
      throw new AuthorizationError('FORBIDDEN_ACTION', 'Cannot revoke another user session');
    }
    await Session.updateOne(
      { _id: sid, status: 'active' },
      { $set: { status: 'revoked', revokedReason: reason } }
    );
    return {
      result: { sid, revoked: true },
      events: [
        {
          type: 'session.revoked',
          resource: 'session',
          id: sid,
          sid,
          userId: String(s.user),
          reason,
        },
      ],
    };
  }

  async function revokeByCookie(cookieValue) {
    const parsed = parseRefreshCookie(cookieValue);
    if (!parsed) return { result: { revoked: false }, events: [] };
    const s = await Session.findById(parsed.sid).lean();
    if (!s) return { result: { revoked: false }, events: [] };
    await Session.updateOne(
      { _id: parsed.sid, status: 'active' },
      { $set: { status: 'revoked', revokedReason: 'logout' } }
    );
    return {
      result: { sid: parsed.sid, revoked: true },
      events: [
        {
          type: 'session.revoked',
          resource: 'session',
          id: parsed.sid,
          sid: parsed.sid,
          userId: String(s.user),
          reason: 'logout',
        },
      ],
    };
  }

  async function revokeAll(userId, reason = 'logout_all') {
    await Session.updateMany(
      { user: userId, status: 'active' },
      { $set: { status: 'revoked', revokedReason: reason } }
    );
    return {
      result: { userId: String(userId), revokedAll: true },
      events: [
        {
          type: 'session.revoked',
          resource: 'session',
          id: String(userId),
          userId: String(userId),
          reason,
        },
      ],
    };
  }

  async function list(userId, currentSid = null) {
    const sessions = await Session.find({ user: userId, status: 'active', expiresAt: { $gt: clock() } })
      .sort({ lastUsedAt: -1 })
      .select('_id createdAt lastUsedAt expiresAt userAgent')
      .lean();
    return sessions.map((s) => ({
      sid: s._id,
      createdAt: s.createdAt,
      lastUsedAt: s.lastUsedAt,
      expiresAt: s.expiresAt,
      userAgent: s.userAgent || '',
      current: s._id === currentSid,
    }));
  }

  return {
    create,
    rotate,
    revoke,
    revokeByCookie,
    revokeAll,
    list,
    signAccessToken,
  };
}

module.exports = { createSessionService, sha256, parseRefreshCookie, SLIDING_MS, ABSOLUTE_MS, GRACE_WINDOW_MS };
