const asyncHandler = require('express-async-handler');
const { presentUser } = require('../presenters/userPresenter');

const COOKIE_NAME = 'rq_rt';

function setRefreshCookie(res, refreshCookie, expiresAt, config) {
  const maxAge = Math.max(0, new Date(expiresAt).getTime() - Date.now());
  res.cookie(COOKIE_NAME, refreshCookie, {
    httpOnly: true,
    secure: Boolean(config.COOKIE_SECURE),
    sameSite: config.CROSS_SITE_COOKIES ? 'none' : 'lax',
    path: '/api/v1/auth',
    maxAge,
  });
}

function clearRefreshCookie(res, config) {
  res.clearCookie(COOKIE_NAME, {
    httpOnly: true,
    secure: Boolean(config.COOKIE_SECURE),
    sameSite: config.CROSS_SITE_COOKIES ? 'none' : 'lax',
    path: '/api/v1/auth',
  });
}

function createAuthController({ authService, sessionService, publisher, config }) {
  return {
    register: asyncHandler(async (req, res) => {
      const meta = { userAgent: req.get('User-Agent'), ip: req.ip };
      const { result, events } = await authService.register(req.valid.body, meta);
      publisher?.publish(events);
      setRefreshCookie(res, result.refreshCookie, result.expiresAt, config);
      res.status(201).json({
        data: {
          accessToken: result.accessToken,
          user: presentUser('me', result.user),
        },
        meta: { requestId: req.requestId },
      });
    }),

    login: asyncHandler(async (req, res) => {
      const meta = { userAgent: req.get('User-Agent'), ip: req.ip };
      const { result, events } = await authService.login(req.valid.body, meta);
      publisher?.publish(events);
      setRefreshCookie(res, result.refreshCookie, result.expiresAt, config);
      res.json({
        data: {
          accessToken: result.accessToken,
          user: presentUser('me', result.user),
        },
        meta: { requestId: req.requestId },
      });
    }),

    refresh: asyncHandler(async (req, res) => {
      const cookieVal = req.cookies?.[COOKIE_NAME];
      const meta = { userAgent: req.get('User-Agent'), ip: req.ip };
      const out = await sessionService.rotate(cookieVal, meta);
      if (out.reuseDetected) {
        clearRefreshCookie(res, config);
        publisher?.publish(out.events);
        return res.status(401).json({
          error: {
            code: 'SESSION_REVOKED',
            message: 'Session revoked due to token reuse',
            requestId: req.requestId,
            details: { reason: 'reuse_detected' },
          },
        });
      }
      setRefreshCookie(res, out.result.refreshCookie, out.result.expiresAt, config);
      return res.json({
        data: {
          accessToken: out.result.accessToken,
          user: presentUser('me', out.result.user),
        },
        meta: { requestId: req.requestId },
      });
    }),

    logout: asyncHandler(async (req, res) => {
      const cookieVal = req.cookies?.[COOKIE_NAME];
      const { events } = await sessionService.revokeByCookie(cookieVal);
      clearRefreshCookie(res, config);
      publisher?.publish(events);
      res.status(204).send();
    }),

    logoutAll: asyncHandler(async (req, res) => {
      const { events } = await sessionService.revokeAll(req.actor.id, 'logout_all');
      clearRefreshCookie(res, config);
      publisher?.publish(events);
      res.status(204).send();
    }),

    me: asyncHandler(async (req, res) => {
      const user = await authService.me(req.actor);
      res.json({
        data: presentUser('me', user),
        meta: { requestId: req.requestId },
      });
    }),

    listSessions: asyncHandler(async (req, res) => {
      const sessions = await sessionService.list(req.actor.id, req.actor.sid);
      res.json({
        data: sessions,
        meta: { requestId: req.requestId },
      });
    }),

    revokeSession: asyncHandler(async (req, res) => {
      const { result, events } = await sessionService.revoke(req.valid.params.sid, req.actor, 'logout');
      publisher?.publish(events);
      res.json({
        data: result,
        meta: { requestId: req.requestId },
      });
    }),
  };
}

module.exports = { createAuthController, COOKIE_NAME };
