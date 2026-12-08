const express = require('express');
const { validate } = require('../../middleware/validate');
const { RegisterBody, LoginBody, RevokeSessionParams } = require('../../schemas/auth.schemas');

function createAuthRoutes({ authController, authenticate, originCheck, rateLimiters }) {
  const router = express.Router();

  router.post(
    '/register',
    rateLimiters.registerGlobalLimiter,
    rateLimiters.credentialIpLimiter,
    validate({ body: RegisterBody }),
    authController.register
  );

  router.post(
    '/login',
    rateLimiters.credentialIpLimiter,
    validate({ body: LoginBody }),
    authController.login
  );

  router.post('/refresh', originCheck, rateLimiters.refreshLimiter, authController.refresh);
  router.post('/logout', originCheck, authController.logout);

  router.use(authenticate);
  router.post('/logout-all', authController.logoutAll);
  router.get('/me', authController.me);
  router.get('/sessions', authController.listSessions);
  router.delete('/sessions/:sid', validate({ params: RevokeSessionParams }), authController.revokeSession);

  return router;
}

module.exports = { createAuthRoutes };
