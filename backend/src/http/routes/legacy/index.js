const express = require('express');
const asyncHandler = require('express-async-handler');
const { z } = require('zod');
const { validate } = require('../../middleware/validate');
const { presentIncident } = require('../../presenters/incidentPresenter');
const { presentFacility } = require('../../presenters/facilityPresenter');
const { presentUser } = require('../../presenters/userPresenter');
const { presentAlert } = require('../../presenters/alertPresenter');
const { incidentViewFor } = require('../../../domain/identity/permissions');
const { AUTHORITY } = require('../../../domain/identity/roles');
const { STATUSES, LEVELS, CATEGORIES } = require('../../../domain/incident/incident.constants');
const { uuid } = require('../../../shared/ids');
const { RegisterBody, LoginBody } = require('../../schemas/auth.schemas');
const { FacilityListQuery } = require('../../schemas/facility.schemas');
const { CreateAlertBody } = require('../../schemas/alert.schemas');
const { idParam } = require('../../schemas/common.schemas');

const LegacyIncidentListQuery = z
  .object({
    status: z.enum(STATUSES).optional(),
    severity: z.enum(LEVELS).optional(),
    category: z.enum(CATEGORIES).optional(),
    scope: z.enum(['mine', 'nearby', 'assigned', 'claimable', 'handover', 'all']).optional(),
  })
  .passthrough();

function createLegacyRouter({
  authService,
  sessionService,
  incidentService,
  incidentQueryService,
  voteService,
  facilityService,
  facilityQueryService,
  alertService,
  classificationService,
  assistantService,
  verificationService,
  authenticate,
  optionalAuthenticate,
  originCheck,
  rateLimiters,
  publisher,
  config,
}) {
  const router = express.Router();

  router.get('/health', (_req, res) => {
    res.json({ success: true, message: 'ResQNet API is running', demoMode: Boolean(config.DEMO_MODE) });
  });

  // Legacy Auth
  router.post(
    '/auth/register',
    rateLimiters.registerGlobalLimiter,
    rateLimiters.credentialIpLimiter,
    validate({ body: RegisterBody }),
    asyncHandler(async (req, res) => {
      const { result, events } = await authService.register(req.valid.body, {
        userAgent: req.get('User-Agent'),
        ip: req.ip,
      });
      publisher?.publish(events);
      res.cookie('rq_rt', result.refreshCookie, {
        httpOnly: true,
        secure: Boolean(config.COOKIE_SECURE),
        sameSite: config.CROSS_SITE_COOKIES ? 'none' : 'lax',
        path: '/api',
        maxAge: Math.max(0, new Date(result.expiresAt).getTime() - Date.now()),
      });
      res.status(201).json({
        success: true,
        accessToken: result.accessToken,
        user: presentUser('me', result.user),
      });
    })
  );

  router.post(
    '/auth/login',
    rateLimiters.credentialIpLimiter,
    validate({ body: LoginBody }),
    asyncHandler(async (req, res) => {
      const { result, events } = await authService.login(req.valid.body, {
        userAgent: req.get('User-Agent'),
        ip: req.ip,
      });
      publisher?.publish(events);
      res.cookie('rq_rt', result.refreshCookie, {
        httpOnly: true,
        secure: Boolean(config.COOKIE_SECURE),
        sameSite: config.CROSS_SITE_COOKIES ? 'none' : 'lax',
        path: '/api',
        maxAge: Math.max(0, new Date(result.expiresAt).getTime() - Date.now()),
      });
      res.json({
        success: true,
        accessToken: result.accessToken,
        user: presentUser('me', result.user),
      });
    })
  );

  router.post(
    '/auth/refresh',
    originCheck,
    rateLimiters.refreshLimiter,
    asyncHandler(async (req, res) => {
      const out = await sessionService.rotate(req.cookies?.rq_rt, {
        userAgent: req.get('User-Agent'),
        ip: req.ip,
      });
      if (out.reuseDetected) {
        res.clearCookie('rq_rt', { path: '/api' });
        publisher?.publish(out.events);
        return res.status(401).json({ success: false, code: 'SESSION_REVOKED', message: 'Session revoked' });
      }
      res.cookie('rq_rt', out.result.refreshCookie, {
        httpOnly: true,
        secure: Boolean(config.COOKIE_SECURE),
        sameSite: config.CROSS_SITE_COOKIES ? 'none' : 'lax',
        path: '/api',
        maxAge: Math.max(0, new Date(out.result.expiresAt).getTime() - Date.now()),
      });
      return res.json({
        success: true,
        accessToken: out.result.accessToken,
        user: presentUser('me', out.result.user),
      });
    })
  );

  router.post(
    '/auth/logout',
    originCheck,
    asyncHandler(async (req, res) => {
      const { events } = await sessionService.revokeByCookie(req.cookies?.rq_rt);
      res.clearCookie('rq_rt', { path: '/api' });
      publisher?.publish(events);
      res.json({ success: true });
    })
  );

  router.get(
    '/auth/me',
    authenticate,
    asyncHandler(async (req, res) => {
      const user = await authService.me(req.actor);
      res.json({ success: true, user: presentUser('me', user) });
    })
  );

  // Legacy Alerts
  router.get(
    '/alerts/active',
    asyncHandler(async (_req, res) => {
      const list = await alertService.listActive();
      res.json({
        success: true,
        alerts: list.map((a) => ({ ...presentAlert('public', a), _id: String(a._id) })),
      });
    })
  );

  router.post(
    '/alerts',
    authenticate,
    validate({ body: CreateAlertBody }),
    asyncHandler(async (req, res) => {
      const { result, events } = await alertService.create(req.actor, req.valid.body, req.get('Idempotency-Key'));
      publisher?.publish(events);
      res.status(201).json({ success: true, alert: { ...presentAlert('eoc', result), _id: String(result._id) } });
    })
  );

  router.patch(
    '/alerts/:id/dismiss',
    authenticate,
    validate({ params: idParam }),
    asyncHandler(async (req, res) => {
      const { result, events } = await alertService.dismiss(req.actor, req.valid.params.id);
      publisher?.publish(events);
      res.json({ success: true, alert: { ...presentAlert('eoc', result), _id: String(result._id) } });
    })
  );

  // Legacy Facilities (public projection when anonymous!)
  router.get(
    '/facilities',
    optionalAuthenticate,
    validate({ query: FacilityListQuery }),
    asyncHandler(async (req, res) => {
      const isAuth = req.actor && !req.actor.anonymous;
      const list = isAuth
        ? await facilityQueryService.list(req.actor, req.valid.query)
        : await facilityQueryService.listPublic(req.valid.query);
      const view = isAuth && AUTHORITY.includes(req.actor.role) ? 'eoc' : 'public';
      res.json({
        success: true,
        facilities: list.map((f) => ({ ...presentFacility(view, f), _id: String(f._id) })),
      });
    })
  );

  router.get(
    '/facilities/mine',
    authenticate,
    asyncHandler(async (req, res) => {
      const facility = await facilityQueryService.mine(req.actor);
      res.json({ success: true, facility: { ...presentFacility('staff', facility), _id: String(facility._id) } });
    })
  );

  // Legacy Incidents (uses presenters & scopes!)
  router.get(
    '/incidents',
    authenticate,
    validate({ query: LegacyIncidentListQuery }),
    asyncHandler(async (req, res) => {
      let scope = req.valid.query.scope;
      if (!scope) {
        if (AUTHORITY.includes(req.actor.role)) scope = 'all';
        else if (req.actor.role === 'rescue_team') scope = 'claimable';
        else scope = 'nearby';
      }
      const filters = {};
      if (req.valid.query.status) filters.status = req.valid.query.status;
      if (req.valid.query.severity) filters.severity = req.valid.query.severity;
      if (req.valid.query.category) filters.category = req.valid.query.category;

      const page = await incidentQueryService.listForActor(req.actor, { scope, filters, limit: 50 });
      const incidents = page.items.map((inc) => {
        const view = incidentViewFor(req.actor, inc) || 'public';
        return { ...presentIncident(view, inc, req.actor), _id: String(inc._id) };
      });
      res.json({ success: true, incidents });
    })
  );

  router.get(
    '/incidents/:id',
    authenticate,
    validate({ params: idParam }),
    asyncHandler(async (req, res) => {
      const { incident, view, linkedReportCount } = await incidentQueryService.getForActor(req.actor, req.valid.params.id);
      res.json({
        success: true,
        incident: { ...presentIncident(view, incident, req.actor, { linkedReportCount }), _id: String(incident._id) },
      });
    })
  );

  router.post(
    '/incidents',
    authenticate,
    express.json({ limit: '64kb' }),
    asyncHandler(async (req, res) => {
      const key = req.get('Idempotency-Key') || uuid();
      const body = req.body || {};
      const coords = body.location?.coordinates || [body.location?.lng, body.location?.lat];
      const normalized = {
        type: body.type === 'sos' ? 'sos' : 'incident_report',
        title: body.title,
        description: body.description,
        category: body.category,
        reportedSeverity: body.reportedSeverity,
        location: {
          lng: Number(coords?.[0]),
          lat: Number(coords?.[1]),
          address: body.location?.address || '',
          source: body.location?.source || 'gps',
        },
      };
      const { result, events, replayed } = await incidentService.create(req.actor, normalized, key);
      if (!replayed) publisher?.publish(events);
      res.status(replayed ? 200 : 201).json({
        success: true,
        incident: { ...presentIncident('owner', result, req.actor), _id: String(result._id) },
      });
    })
  );

  router.patch(
    '/incidents/:id/status',
    authenticate,
    validate({ params: idParam }),
    asyncHandler(async (req, res) => {
      const body = req.body || {};
      const id = req.valid.params.id;
      let out;
      if (body.assignedTeam) {
        out = await incidentService.assign(req.actor, id, {
          teamId: body.assignedTeam,
          reason: body.note || body.reason,
          expectedRevision: body.expectedRevision ?? 0,
        });
      } else if (body.status === 'dispatched' && req.actor.role === 'rescue_team') {
        out = await incidentService.claim(req.actor, id, { expectedRevision: body.expectedRevision });
      } else {
        out = await incidentService.transition(req.actor, id, {
          to: body.status,
          reason: body.note || body.reason,
          resolution: body.resolution || (body.status === 'resolved' ? { code: 'assisted', note: body.note || 'Resolved' } : undefined),
          expectedRevision: body.expectedRevision,
        });
      }
      publisher?.publish(out.events);
      const view = incidentViewFor(req.actor, out.result);
      res.json({
        success: true,
        incident: { ...presentIncident(view, out.result, req.actor), _id: String(out.result._id) },
      });
    })
  );

  router.post(
    '/incidents/:id/vote',
    authenticate,
    validate({ params: idParam }),
    asyncHandler(async (req, res) => {
      const { result, events } = await voteService.vote(req.actor, req.valid.params.id, {
        vote: req.body?.vote,
      });
      publisher?.publish(events);
      res.json({ success: true, ...result });
    })
  );

  router.post(
    '/incidents/:id/verify',
    authenticate,
    validate({ params: idParam }),
    asyncHandler(async (req, res) => {
      const { result, events } = await incidentService.decideAuthority(req.actor, req.valid.params.id, {
        decision: req.body?.decision,
        note: req.body?.note || req.body?.reason || '',
        expectedRevision: req.body?.expectedRevision,
      });
      publisher?.publish(events);
      const view = incidentViewFor(req.actor, result);
      res.json({
        success: true,
        incident: { ...presentIncident(view, result, req.actor), _id: String(result._id) },
      });
    })
  );

  router.post(
    '/ai/analyze',
    authenticate,
    asyncHandler(async (req, res) => {
      const result = await classificationService.preview(req.actor, req.body || {});
      res.json({ success: true, analysis: result });
    })
  );

  router.post(
    '/ai/chat',
    authenticate,
    asyncHandler(async (req, res) => {
      const result = await assistantService.reply(req.actor, req.body || {});
      res.json({ success: true, ...result });
    })
  );

  router.get(
    '/users/verification-queue',
    authenticate,
    asyncHandler(async (req, res) => {
      const list = await verificationService.list(req.actor, { status: req.query?.status || 'pending' });
      res.json({ success: true, users: list.map((u) => ({ ...presentUser('submission', u), _id: String(u._id) })) });
    })
  );

  return router;
}

module.exports = { createLegacyRouter };
