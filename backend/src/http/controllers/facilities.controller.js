const asyncHandler = require('express-async-handler');
const { AUTHORITY } = require('../../domain/identity/roles');
const { presentFacility } = require('../presenters/facilityPresenter');

function createFacilitiesController({ facilityService, facilityQueryService, publisher }) {
  return {
    listPublic: asyncHandler(async (req, res) => {
      const list = await facilityQueryService.listPublic(req.valid.query);
      res.json({
        data: list.map((f) => presentFacility('public', f)),
        meta: { requestId: req.requestId },
      });
    }),

    list: asyncHandler(async (req, res) => {
      const list = await facilityQueryService.list(req.actor, req.valid.query);
      const view = AUTHORITY.includes(req.actor.role) ? 'eoc' : 'public';
      res.json({
        data: list.map((f) => presentFacility(view, f)),
        meta: { requestId: req.requestId },
      });
    }),

    mine: asyncHandler(async (req, res) => {
      const facility = await facilityQueryService.mine(req.actor);
      res.json({
        data: presentFacility('staff', facility),
        meta: { requestId: req.requestId },
      });
    }),

    create: asyncHandler(async (req, res) => {
      const { result, events } = await facilityService.create(req.actor, req.valid.body);
      publisher?.publish(events);
      const view = AUTHORITY.includes(req.actor.role) ? 'eoc' : 'staff';
      res.status(201).json({
        data: presentFacility(view, result),
        meta: { requestId: req.requestId },
      });
    }),

    updateProfile: asyncHandler(async (req, res) => {
      const { result, events } = await facilityService.updateProfile(req.actor, req.valid.params.id, req.valid.body);
      publisher?.publish(events);
      const view = AUTHORITY.includes(req.actor.role) ? 'eoc' : 'staff';
      res.json({
        data: presentFacility(view, result),
        meta: { requestId: req.requestId },
      });
    }),

    updateOccupancy: asyncHandler(async (req, res) => {
      const { result, events } = await facilityService.updateOccupancy(req.actor, req.valid.params.id, req.valid.body);
      publisher?.publish(events);
      const view = AUTHORITY.includes(req.actor.role) ? 'eoc' : 'staff';
      res.json({
        data: presentFacility(view, result),
        meta: { requestId: req.requestId },
      });
    }),
  };
}

module.exports = { createFacilitiesController };
