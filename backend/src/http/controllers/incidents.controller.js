const asyncHandler = require('express-async-handler');
const { incidentViewFor, can } = require('../../domain/identity/permissions');
const { assertVoteEligible } = require('../../domain/incident/incidentRules');

function canActorVote(actor, incident) {
  if (!can(actor, 'incident.vote', incident)) return false;
  try {
    assertVoteEligible(actor, incident, null, new Date());
    return true;
  } catch {
    return false;
  }
}
const { presentIncident } = require('../presenters/incidentPresenter');

function createIncidentsController({ incidentService, incidentQueryService, voteService, publisher }) {
  return {
    create: asyncHandler(async (req, res) => {
      const key = req.valid.headers['idempotency-key'];
      const { result, events, replayed } = await incidentService.create(req.actor, req.valid.body, key);
      if (!replayed) publisher?.publish(events);
      if (replayed) res.setHeader('Idempotent-Replayed', 'true');
      res.status(replayed ? 200 : 201).json({
        data: presentIncident('owner', result, req.actor),
        meta: { requestId: req.requestId, replayed },
      });
    }),

    list: asyncHandler(async (req, res) => {
      const { scope, cursor, limit, ...filters } = req.valid.query;
      const page = await incidentQueryService.listForActor(req.actor, { scope, filters, cursor, limit });
      // Never fall back to a broader view: items the caller may not see are dropped.
      const items = page.items
        .map((inc) => {
          const view = incidentViewFor(req.actor, inc, { handover: scope === 'handover' });
          return view ? presentIncident(view, inc, req.actor) : null;
        })
        .filter(Boolean);
      res.json({
        data: items,
        meta: {
          requestId: req.requestId,
          nextCursor: page.nextCursor,
          hasMore: page.hasMore,
        },
      });
    }),

    summary: asyncHandler(async (req, res) => {
      const summary = await incidentQueryService.summaryForEoc(req.actor);
      res.json({
        data: summary,
        meta: { requestId: req.requestId },
      });
    }),

    get: asyncHandler(async (req, res) => {
      const { incident, view, linkedReportCount } = await incidentQueryService.getForActor(req.actor, req.valid.params.id);
      const data = presentIncident(view, incident, req.actor, { linkedReportCount });
      // Voters see an incident through the public (or responder) view, so that is where their own
      // vote and eligibility must be returned. The reporter can never vote on their own report.
      if (view === 'public' || view === 'responder') {
        const ownVote = await voteService.getOwnVote(req.actor, req.valid.params.id);
        data.myVote = ownVote.vote;
        data.canVote = canActorVote(req.actor, incident);
        data.crowdSummary = {
          confirmCount: incident.crowdSummary?.confirmCount || 0,
          disputeCount: incident.crowdSummary?.disputeCount || 0,
        };
      }
      res.json({
        data,
        meta: { requestId: req.requestId },
      });
    }),

    transition: asyncHandler(async (req, res) => {
      const { result, events } = await incidentService.transition(req.actor, req.valid.params.id, req.valid.body);
      publisher?.publish(events);
      const view = incidentViewFor(req.actor, result);
      res.json({
        data: presentIncident(view, result, req.actor),
        meta: { requestId: req.requestId },
      });
    }),

    claim: asyncHandler(async (req, res) => {
      const { result, events } = await incidentService.claim(req.actor, req.valid.params.id, req.valid.body);
      publisher?.publish(events);
      res.json({
        data: presentIncident('responder', result, req.actor),
        meta: { requestId: req.requestId },
      });
    }),

    assign: asyncHandler(async (req, res) => {
      const { result, events } = await incidentService.assign(req.actor, req.valid.params.id, req.valid.body);
      publisher?.publish(events);
      res.json({
        data: presentIncident('eoc', result, req.actor),
        meta: { requestId: req.requestId },
      });
    }),

    unassign: asyncHandler(async (req, res) => {
      const { result, events } = await incidentService.unassign(req.actor, req.valid.params.id, req.valid.body);
      publisher?.publish(events);
      res.json({
        data: presentIncident('eoc', result, req.actor),
        meta: { requestId: req.requestId },
      });
    }),

    vote: asyncHandler(async (req, res) => {
      const { result, events } = await voteService.vote(req.actor, req.valid.params.id, req.valid.body);
      publisher?.publish(events);
      res.json({
        data: result,
        meta: { requestId: req.requestId },
      });
    }),

    withdrawVote: asyncHandler(async (req, res) => {
      const { result, events } = await voteService.withdraw(req.actor, req.valid.params.id);
      publisher?.publish(events);
      res.json({
        data: result,
        meta: { requestId: req.requestId },
      });
    }),

    decideAuthority: asyncHandler(async (req, res) => {
      const { result, events } = await incidentService.decideAuthority(req.actor, req.valid.params.id, req.valid.body);
      publisher?.publish(events);
      const view = incidentViewFor(req.actor, result);
      res.json({
        data: presentIncident(view, result, req.actor),
        meta: { requestId: req.requestId },
      });
    }),

    overrideSeverity: asyncHandler(async (req, res) => {
      const { result, events } = await incidentService.overrideSeverity(req.actor, req.valid.params.id, req.valid.body);
      publisher?.publish(events);
      res.json({
        data: presentIncident('eoc', result, req.actor),
        meta: { requestId: req.requestId },
      });
    }),

    overrideCategory: asyncHandler(async (req, res) => {
      const { result, events } = await incidentService.overrideCategory(req.actor, req.valid.params.id, req.valid.body);
      publisher?.publish(events);
      res.json({
        data: presentIncident('eoc', result, req.actor),
        meta: { requestId: req.requestId },
      });
    }),

    duplicateCandidates: asyncHandler(async (req, res) => {
      const candidates = await incidentQueryService.duplicateCandidates(req.actor, req.valid.params.id);
      res.json({
        data: candidates,
        meta: { requestId: req.requestId },
      });
    }),

    dismissDuplicate: asyncHandler(async (req, res) => {
      const { result, events } = await incidentService.dismissDuplicate(req.actor, req.valid.params.id, req.valid.body);
      publisher?.publish(events);
      res.json({
        data: presentIncident('eoc', result, req.actor),
        meta: { requestId: req.requestId },
      });
    }),

    merge: asyncHandler(async (req, res) => {
      const { result, events } = await incidentService.merge(req.actor, req.valid.params.id, req.valid.body);
      publisher?.publish(events);
      res.json({
        data: presentIncident('eoc', result, req.actor),
        meta: { requestId: req.requestId },
      });
    }),

    unmerge: asyncHandler(async (req, res) => {
      const { result, events } = await incidentService.unmerge(req.actor, req.valid.params.id, req.valid.body);
      publisher?.publish(events);
      res.json({
        data: presentIncident('eoc', result, req.actor),
        meta: { requestId: req.requestId },
      });
    }),
  };
}

module.exports = { createIncidentsController };
