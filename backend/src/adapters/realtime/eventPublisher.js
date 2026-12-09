const { eventId } = require('../../shared/ids');
const { roomsFor } = require('./rooms');

function idOf(v) {
  if (!v) return null;
  return typeof v === 'object' && v._id ? String(v._id) : String(v);
}

// One logical event may be delivered to several rooms (e.g. role:eoc AND user:<reporter> when
// an EOC operator is also the reporter). The eventId is generated once per logical event so the
// client can de-duplicate those deliveries.
const EVENT_ID = Symbol('eventId');

function envelope(event, summary) {
  if (!event[EVENT_ID]) event[EVENT_ID] = eventId();
  return {
    type: event.type,
    eventId: event[EVENT_ID],
    occurredAt: new Date().toISOString(),
    resource: event.resource,
    id: String(event.id),
    revision: event.revision ?? undefined,
    changes: event.changes ?? undefined,
    summary,
  };
}

function createEventPublisher(io, { models = null, logger = console } = {}) {
  function emitTo(room, event, summary) {
    if (!io) return;
    io.to(room).emit(event.type, envelope(event, summary));
  }

  function routeEvent(event) {
    const inc = event.incident;
    switch (event.type) {
      case 'incident.created': {
        const coords = inc.location?.coordinates || [];
        emitTo('role:eoc', event, {
          status: inc.status,
          severity: inc.severity,
          category: inc.category,
          type: inc.type,
          escalated: Boolean(inc.escalated),
          lng: coords[0] ?? null,
          lat: coords[1] ?? null,
        });
        const reporterId = idOf(inc.reportedBy);
        if (reporterId) emitTo(`user:${reporterId}`, event, { status: inc.status });
        if (['high', 'critical'].includes(inc.severity) || inc.type === 'sos') {
          emitTo('responders', event, { severity: inc.severity, category: inc.category, type: inc.type });
        }
        break;
      }
      case 'incident.escalated': {
        emitTo('role:eoc', event, { severity: inc.severity, type: inc.type });
        break;
      }
      case 'incident.updated': {
        emitTo('role:eoc', event, {
          severity: inc.severity,
          trustState: inc.verification?.trustState,
          aiStatus: inc.aiAnalysis?.status,
        });
        const reporterId = idOf(inc.reportedBy);
        if (reporterId) {
          emitTo(`user:${reporterId}`, event, { severity: inc.severity, trustState: inc.verification?.trustState });
        }
        const teamId = idOf(inc.assignedTeam);
        if (teamId) {
          emitTo(`user:${teamId}`, event, { severity: inc.severity, trustState: inc.verification?.trustState });
        }
        break;
      }
      case 'incident.statusChanged': {
        const summary = { status: inc.status };
        emitTo('role:eoc', event, summary);
        const reporterId = idOf(inc.reportedBy);
        if (reporterId) emitTo(`user:${reporterId}`, event, summary);
        const teamId = idOf(inc.assignedTeam);
        if (teamId) emitTo(`user:${teamId}`, event, summary);
        const prevTeamId = idOf(event.previousTeamId || inc.assignment?.previousTeam);
        if (prevTeamId && prevTeamId !== teamId) emitTo(`user:${prevTeamId}`, event, summary);
        if (
          ['reported', 'acknowledged'].includes(event.fromStatus) ||
          ['reported', 'acknowledged'].includes(inc.status)
        ) {
          emitTo('responders', event, summary);
        }
        break;
      }
      case 'incident.assigned': {
        emitTo('role:eoc', event, { status: inc.status, assigned: Boolean(event.newTeamId) });
        if (event.newTeamId) {
          emitTo(`user:${event.newTeamId}`, event, { status: inc.status, assigned: true });
        }
        if (event.previousTeamId) {
          emitTo(`user:${event.previousTeamId}`, event, { status: inc.status, assigned: false });
        }
        const reporterId = idOf(inc.reportedBy);
        if (reporterId) emitTo(`user:${reporterId}`, event, { status: inc.status });
        break;
      }
      case 'incident.duplicateSuggested': {
        emitTo('role:eoc', event, {
          candidateId: event.suggestion?.candidateId ? String(event.suggestion.candidateId) : null,
          score: event.suggestion?.score ?? null,
        });
        break;
      }
      case 'incident.merged': {
        const summary = { status: inc.status, duplicateOf: idOf(inc.duplicateOf) };
        emitTo('role:eoc', event, summary);
        const reporterId = idOf(inc.reportedBy);
        if (reporterId) emitTo(`user:${reporterId}`, event, summary);
        const targetTeamId = idOf(event.targetIncident?.assignedTeam);
        if (targetTeamId) emitTo(`user:${targetTeamId}`, event, summary);
        break;
      }
      case 'incident.verificationChanged': {
        const summary = {
          authorityStatus: inc.authorityVerification?.status,
          trustState: inc.verification?.trustState,
        };
        emitTo('role:eoc', event, summary);
        const reporterId = idOf(inc.reportedBy);
        if (reporterId) emitTo(`user:${reporterId}`, event, summary);
        const teamId = idOf(inc.assignedTeam);
        if (teamId) emitTo(`user:${teamId}`, event, summary);
        break;
      }
      case 'facility.updated': {
        const fac = event.facility;
        const total = Number(fac.capacityTotal || 1);
        const used = Number(fac.capacityUsed || 0);
        const occupancyPercent = Math.min(100, Math.max(0, Math.round((used / total) * 100)));
        emitTo('public', event, { status: fac.status, occupancyPercent });
        emitTo('role:eoc', event, { status: fac.status, capacityUsed: used, capacityTotal: total });
        break;
      }
      case 'alert.created': {
        emitTo('public', event, { severity: event.alert?.severity || 'warning' });
        break;
      }
      case 'alert.dismissed': {
        emitTo('public', event, {});
        break;
      }
      case 'user.verificationChanged': {
        emitTo(`user:${event.userId}`, event, event.summary || {});
        refreshRooms(event.userId).catch(() => {});
        break;
      }
      case 'session.revoked': {
        if (event.sid) {
          disconnectSession(event.sid, event.reason).catch(() => {});
        } else if (event.userId) {
          disconnectUser(event.userId, event.reason).catch(() => {});
        }
        break;
      }
      default:
        break;
    }
  }

  function publish(events = []) {
    if (!io || !Array.isArray(events) || events.length === 0) return;
    try {
      for (const evt of events) {
        routeEvent(evt);
      }
    } catch (err) {
      logger.error?.({ err }, '[eventPublisher] Failed to publish realtime event');
    }
  }

  async function disconnectSession(sid, reason = 'revoked') {
    if (!io) return;
    io.in(`session:${sid}`).emit('session.revoked', { reason });
    io.in(`session:${sid}`).disconnectSockets(true);
  }

  async function disconnectUser(userId, reason = 'revoked') {
    if (!io) return;
    io.in(`user:${userId}`).emit('session.revoked', { reason });
    io.in(`user:${userId}`).disconnectSockets(true);
  }

  async function refreshRooms(userId) {
    if (!io || !models?.User) return;
    const user = await models.User.findById(userId)
      .select('role accountStatus verification.status')
      .lean();
    if (!user) return;
    const actor = {
      id: String(user._id),
      role: user.role,
      verification: user.verification?.status || 'not_required',
      accountStatus: user.accountStatus,
    };
    const sockets = await io.in(`user:${userId}`).fetchSockets();
    for (const s of sockets) {
      const wanted = new Set(roomsFor(actor, s.data?.sid));
      const current = new Set(s.rooms);
      for (const r of current) {
        if (r !== s.id && !wanted.has(r)) s.leave(r);
      }
      for (const r of wanted) {
        if (!current.has(r)) s.join(r);
      }
    }
  }

  return { publish, disconnectSession, disconnectUser, refreshRooms };
}

module.exports = { createEventPublisher };
