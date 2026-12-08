const asyncHandler = require('express-async-handler');
const { presentAlert } = require('../presenters/alertPresenter');

function createAlertsController({ alertService, publisher }) {
  return {
    listActive: asyncHandler(async (req, res) => {
      const list = await alertService.listActive();
      res.json({
        data: list.map((a) => presentAlert('public', a)),
        meta: { requestId: req.requestId },
      });
    }),

    create: asyncHandler(async (req, res) => {
      const key = req.valid.headers?.['idempotency-key'];
      const { result, events, replayed } = await alertService.create(req.actor, req.valid.body, key);
      if (!replayed) publisher?.publish(events);
      res.status(replayed ? 200 : 201).json({
        data: presentAlert('eoc', result),
        meta: { requestId: req.requestId, replayed },
      });
    }),

    dismiss: asyncHandler(async (req, res) => {
      const { result, events } = await alertService.dismiss(req.actor, req.valid.params.id);
      publisher?.publish(events);
      res.json({
        data: presentAlert('eoc', result),
        meta: { requestId: req.requestId },
      });
    }),
  };
}

module.exports = { createAlertsController };
