const jwt = require('jsonwebtoken');
const { AuthenticationError, AuthorizationError } = require('../../shared/errors');
const { ANONYMOUS } = require('../../domain/identity/permissions');
const { setActorInContext } = require('../../config/logger');

function extractBearer(req) {
  const header = req.get('Authorization');
  if (!header || !header.startsWith('Bearer ')) return null;
  const token = header.slice(7).trim();
  return token || null;
}

function createAuthenticate({ models, config }) {
  const { User, Session } = models;

  async function resolveActorFromToken(token) {
    let claims;
    try {
      claims = jwt.verify(token, config.JWT_ACCESS_SECRET, {
        algorithms: ['HS256'],
        issuer: 'resqnet',
        audience: 'resqnet-api',
      });
    } catch (err) {
      if (err?.name === 'TokenExpiredError') {
        throw new AuthenticationError('TOKEN_EXPIRED', 'Access token expired');
      }
      throw new AuthenticationError('TOKEN_INVALID', 'Invalid access token');
    }

    // Database errors from here on propagate untouched -> 503 DATABASE_UNAVAILABLE (F-11)
    const [user, session] = await Promise.all([
      User.findById(claims.sub)
        .select('name role accountStatus verification.status organizationName passwordChangedAt createdAt')
        .lean(),
      claims.sid ? Session.findById(claims.sid).select('status user').lean() : Promise.resolve(null),
    ]);

    if (!user) {
      throw new AuthenticationError('TOKEN_INVALID', 'User not found for token');
    }
    if (!session || session.status !== 'active' || String(session.user) !== String(claims.sub)) {
      throw new AuthenticationError('SESSION_REVOKED', 'Session has been revoked');
    }
    if (user.accountStatus === 'suspended') {
      throw new AuthorizationError('ACCOUNT_SUSPENDED', 'Account has been suspended');
    }

    return {
      id: String(user._id),
      role: user.role,
      verification: user.verification?.status || 'not_required',
      accountStatus: user.accountStatus || 'active',
      name: user.name,
      organizationName: user.organizationName || '',
      createdAt: user.createdAt,
      sid: claims.sid,
    };
  }

  async function authenticate(req, _res, next) {
    try {
      const token = extractBearer(req);
      if (!token) {
        return next(new AuthenticationError('AUTHENTICATION_REQUIRED', 'Bearer access token required'));
      }
      const actor = await resolveActorFromToken(token);
      req.actor = actor;
      setActorInContext(actor.id);
      return next();
    } catch (err) {
      return next(err);
    }
  }

  async function optionalAuthenticate(req, _res, next) {
    try {
      const token = extractBearer(req);
      if (!token) {
        req.actor = ANONYMOUS;
        return next();
      }
      const actor = await resolveActorFromToken(token);
      req.actor = actor;
      setActorInContext(actor.id);
      return next();
    } catch (err) {
      return next(err);
    }
  }

  return { authenticate, optionalAuthenticate };
}

module.exports = { createAuthenticate, extractBearer };
