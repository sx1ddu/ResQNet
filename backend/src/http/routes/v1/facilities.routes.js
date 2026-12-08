const express = require('express');
const { validate } = require('../../middleware/validate');
const { requirePermission } = require('../../middleware/requirePermission');
const { idParam } = require('../../schemas/common.schemas');
const {
  FacilityListQuery,
  FacilityCreateBody,
  FacilityUpdateBody,
  OccupancyBody,
} = require('../../schemas/facility.schemas');

function createFacilitiesRoutes({ facilitiesController, authenticate }) {
  const router = express.Router();

  router.get('/public', validate({ query: FacilityListQuery }), facilitiesController.listPublic);

  router.use(authenticate);
  router.get('/', validate({ query: FacilityListQuery }), facilitiesController.list);
  router.get('/mine', requirePermission('facility.readOwn'), facilitiesController.mine);
  router.post('/', requirePermission('facility.create'), validate({ body: FacilityCreateBody }), facilitiesController.create);
  router.patch('/:id', validate({ params: idParam, body: FacilityUpdateBody }), facilitiesController.updateProfile);
  router.put('/:id/occupancy', validate({ params: idParam, body: OccupancyBody }), facilitiesController.updateOccupancy);

  return router;
}

module.exports = { createFacilitiesRoutes };
