const express = require('express');
const { validate } = require('../../middleware/validate');
const { requirePermission } = require('../../middleware/requirePermission');
const { idParam } = require('../../schemas/common.schemas');
const {
  makeIncidentCreateBody,
  IncidentCreateHeaders,
  IncidentListQuery,
  TransitionBody,
  ClaimBody,
  AssignBody,
  UnassignBody,
  VoteBody,
  AuthorityDecisionBody,
  OverrideSeverityBody,
  OverrideCategoryBody,
  DismissDuplicateBody,
  MergeBody,
  UnmergeBody,
} = require('../../schemas/incident.schemas');

function createIncidentsRoutes({ incidentsController, authenticate, config }) {
  const router = express.Router();
  const IncidentCreateBody = makeIncidentCreateBody(config);

  router.use(authenticate);

  router.post(
    '/',
    express.json({ limit: '64kb' }),
    requirePermission('incident.create'),
    validate({ headers: IncidentCreateHeaders, body: IncidentCreateBody }),
    incidentsController.create
  );

  router.get('/', validate({ query: IncidentListQuery }), incidentsController.list);
  router.get('/summary', requirePermission('incident.readSummary'), incidentsController.summary);
  router.get('/:id', validate({ params: idParam }), incidentsController.get);

  router.post('/:id/transitions', validate({ params: idParam, body: TransitionBody }), incidentsController.transition);
  router.post('/:id/claim', requirePermission('incident.claim'), validate({ params: idParam, body: ClaimBody }), incidentsController.claim);
  router.put('/:id/assignment', requirePermission('incident.assign'), validate({ params: idParam, body: AssignBody }), incidentsController.assign);
  router.delete('/:id/assignment', requirePermission('incident.assign'), validate({ params: idParam, body: UnassignBody }), incidentsController.unassign);

  router.put('/:id/votes/me', validate({ params: idParam, body: VoteBody }), incidentsController.vote);
  router.delete('/:id/votes/me', validate({ params: idParam }), incidentsController.withdrawVote);

  router.post('/:id/authority-decisions', validate({ params: idParam, body: AuthorityDecisionBody }), incidentsController.decideAuthority);
  router.post('/:id/severity-override', requirePermission('incident.overrideSeverity'), validate({ params: idParam, body: OverrideSeverityBody }), incidentsController.overrideSeverity);
  router.post('/:id/category-override', requirePermission('incident.overrideCategory'), validate({ params: idParam, body: OverrideCategoryBody }), incidentsController.overrideCategory);

  router.get('/:id/duplicate-candidates', requirePermission('incident.merge'), validate({ params: idParam }), incidentsController.duplicateCandidates);
  router.post('/:id/duplicate-suggestion/dismiss', requirePermission('incident.merge'), validate({ params: idParam, body: DismissDuplicateBody }), incidentsController.dismissDuplicate);
  router.post('/:id/merge', requirePermission('incident.merge'), validate({ params: idParam, body: MergeBody }), incidentsController.merge);
  router.post('/:id/unmerge', requirePermission('incident.merge'), validate({ params: idParam, body: UnmergeBody }), incidentsController.unmerge);

  return router;
}

module.exports = { createIncidentsRoutes };
