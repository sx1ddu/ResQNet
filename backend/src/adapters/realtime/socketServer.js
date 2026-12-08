const { Server } = require('socket.io');
const jwt = require('jsonwebtoken');
const { createCorsOptions } = require('../../config/cors');
const { ANONYMOUS } = require('../../domain/identity/permissions');
const { roomsFor } = require('./rooms');

function createSocketServer(httpServer, { models, config, logger = console }) {
  const { User, Session } = models;
  const io = new Server(httpServer, {
    cors: createCorsOptions(config),
    maxHttpBufferSize: 16 * 1024,
    connectionStateRecovery: {
      maxDisconnectionDuration: 60 * 1000,
    },
  });

  const userSocketCounts = new Map();
  const anonIpCounts = new Map();

  io.use(async (socket, next) => {
    const token = socket.handshake.auth?.token;
    if (!token) {
      if (config.REALTIME_PUBLIC_ALERTS === false) {
        return next(new Error('AUTHENTICATION_REQUIRED'));
      }
      const ip = socket.handshake.address || 'unknown';
      const curAnon = anonIpCounts.get(ip) || 0;
      if (curAnon >= 50) {
        return next(new Error('CONNECTION_LIMIT_EXCEEDED'));
      }
      socket.data.actor = ANONYMOUS;
      socket.data.sid = null;
      socket.data.anonIp = ip;
      return next();
    }

    let claims;
    try {
      claims = jwt.verify(token, config.JWT_ACCESS_SECRET, {
        algorithms: ['HS256'],
        issuer: 'resqnet',
        audience: 'resqnet-api',
      });
    } catch (err) {
      return next(new Error(err?.name === 'TokenExpiredError' ? 'TOKEN_EXPIRED' : 'TOKEN_INVALID'));
    }

    try {
      const [user, session] = await Promise.all([
        User.findById(claims.sub).select('name role accountStatus verification.status').lean(),
        Session.findById(claims.sid).select('status user').lean(),
      ]);
      if (!user) return next(new Error('TOKEN_INVALID'));
      if (!session || session.status !== 'active' || String(session.user) !== String(claims.sub)) {
        return next(new Error('SESSION_REVOKED'));
      }
      if (user.accountStatus !== 'active') {
        return next(new Error('ACCOUNT_SUSPENDED'));
      }

      const uid = String(user._id);
      if ((userSocketCounts.get(uid) || 0) >= 5) {
        return next(new Error('CONNECTION_LIMIT_EXCEEDED'));
      }

      socket.data.actor = {
        id: uid,
        role: user.role,
        verification: user.verification?.status || 'not_required',
        accountStatus: user.accountStatus,
        name: user.name,
        sid: claims.sid,
      };
      socket.data.sid = claims.sid;
      socket.data.exp = claims.exp;
      return next();
    } catch {
      return next(new Error('DATABASE_UNAVAILABLE'));
    }
  });

  io.on('connection', (socket) => {
    const actor = socket.data.actor;
    const rooms = roomsFor(actor, socket.data.sid);
    for (const r of rooms) socket.join(r);

    if (actor.anonymous) {
      const ip = socket.data.anonIp || 'unknown';
      anonIpCounts.set(ip, (anonIpCounts.get(ip) || 0) + 1);
    } else {
      userSocketCounts.set(actor.id, (userSocketCounts.get(actor.id) || 0) + 1);
    }

    let expiryTimer = null;
    if (!actor.anonymous && socket.data.exp) {
      const delayMs = Math.max(1000, socket.data.exp * 1000 - Date.now() + 30000);
      expiryTimer = setTimeout(() => {
        socket.disconnect(true);
      }, Math.min(delayMs, 24 * 60 * 60 * 1000));
      expiryTimer.unref?.();
    }

    socket.onAny((eventName) => {
      logger.warn?.({ eventName, actorId: actor.id || 'anon' }, '[socket] Ignored unexpected inbound socket event');
    });

    socket.on('disconnect', () => {
      if (expiryTimer) clearTimeout(expiryTimer);
      if (actor.anonymous) {
        const ip = socket.data.anonIp || 'unknown';
        const nextCount = Math.max(0, (anonIpCounts.get(ip) || 1) - 1);
        if (nextCount === 0) anonIpCounts.delete(ip);
        else anonIpCounts.set(ip, nextCount);
      } else {
        const nextCount = Math.max(0, (userSocketCounts.get(actor.id) || 1) - 1);
        if (nextCount === 0) userSocketCounts.delete(actor.id);
        else userSocketCounts.set(actor.id, nextCount);
      }
    });
  });

  return io;
}

module.exports = { createSocketServer };
