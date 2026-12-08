const { dbState, isDatabaseConnected } = require('../../config/database');
const { AppError } = require('../../shared/errors');

function createHealthController({ config }) {
  return {
    getLive(req, res) {
      res.json({
        data: {
          status: 'ok',
          demoMode: Boolean(config.DEMO_MODE),
        },
        meta: { requestId: req.requestId },
      });
    },

    getReady(req, res, next) {
      const dbUp = isDatabaseConnected();
      const ready = dbState.ready && dbUp && !dbState.shuttingDown;
      if (!ready) {
        return next(
          new AppError('SERVICE_NOT_READY', 'Service is not ready to accept traffic', {
            status: 503,
            expose: true,
            details: {
              checks: {
                db: dbUp ? 'up' : 'down',
                shuttingDown: dbState.shuttingDown,
                initialized: dbState.ready,
              },
            },
          })
        );
      }
      return res.json({
        data: {
          status: 'ready',
          demoMode: Boolean(config.DEMO_MODE),
          aiProvider: config.AI_PROVIDER,
          checks: { db: 'up' },
        },
        meta: { requestId: req.requestId },
      });
    },
  };
}

module.exports = { createHealthController };
