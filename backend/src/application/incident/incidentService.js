const { assertCan } = require('../../domain/identity/permissions');
const { assertTransitionAllowed } = require('../../domain/incident/stateMachine');
const { derive } = require('../../domain/incident/derive');
const { computeCategory, assertMergeRules } = require('../../domain/incident/incidentRules');
const { rank } = require('../../domain/incident/severityPolicy');
const { ValidationError, NotFoundError, ConflictError } = require('../../shared/errors');

const UUID_V4_REGEX = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

function idOf(val) {
  if (!val) return null;
  return typeof val === 'object' && val._id ? String(val._id) : String(val);
}

function createIncidentService({
  repo,
  models,
  classifier,
  duplicateAdvisor,
  reputationService,
  rateLimitService,
  fileService = null,
  aiEnrichmentService = null,
  config = {},
  logger = console,
  clock = () => new Date(),
}) {
  const { User } = models;
  const maxActiveAssignments = config.MAX_ACTIVE_ASSIGNMENTS || 3;

  function buildEvent(type, incident, extra = {}) {
    return {
      type,
      resource: 'incident',
      id: String(incident._id),
      revision: incident.revision,
      incident,
      ...extra,
    };
  }

  async function create(actor, input, idempotencyKey) {
    assertCan(actor, 'incident.create');
    if (!idempotencyKey || !UUID_V4_REGEX.test(idempotencyKey)) {
      throw new ValidationError('IDEMPOTENCY_KEY_REQUIRED', 'A valid UUID v4 Idempotency-Key header is required');
    }

    // 1. Replay check before rate limiting
    const existing = await repo.findByIdempotencyKey(actor.id, idempotencyKey);
    if (existing) {
      return { result: existing, events: [], replayed: true };
    }

    // 2. Per-user creation limits: 5 per 10 min (non-SOS), 20 per day (all)
    if (rateLimitService) {
      rateLimitService.checkLimit(`inc:create:day:${actor.id}`, 20, 24 * 60 * 60 * 1000, { token: idempotencyKey });
      if (input.type !== 'sos') {
        rateLimitService.checkLimit(`inc:create:10m:${actor.id}`, 5, 10 * 60 * 1000, { token: idempotencyKey });
      }
    }

    const now = clock();
    const rules = await classifier.classifyLocal({
      title: input.title,
      description: input.description,
      type: input.type || 'incident_report',
    });

    const effectiveInitialCategory = computeCategory({
      reported: input.category || null,
      suggested: rules.suggestedCategory,
    });

    const dup = duplicateAdvisor
      ? await duplicateAdvisor.findSuggestion({
          location: { type: 'Point', coordinates: [input.location.lng, input.location.lat] },
          category: effectiveInitialCategory,
          title: input.title,
          description: input.description,
        })
      : null;

    const reporterReputation = reputationService ? await reputationService.forUser(actor.id) : 0.5;

    let attachments = [];
    if (Array.isArray(input.attachmentIds) && input.attachmentIds.length > 0 && fileService) {
      attachments = await fileService.linkBatch(actor, input.attachmentIds, {
        purpose: 'incident_photo',
        linkedTo: `pending:${idempotencyKey}`,
      });
    }

    const aiEnabled = Boolean(classifier.isAiEnabled);
    const baseState = {
      type: input.type || 'incident_report',
      title: input.title,
      description: input.description,
      categoryAssessment: {
        reported: input.category || null,
        suggested: rules.suggestedCategory,
        override: null,
      },
      severityAssessment: {
        reported: input.reportedSeverity || null,
        suggested: rules.suggestedSeverity,
        suggestedBy: 'rules',
        override: null,
      },
      status: 'reported',
      revision: 0,
      location: {
        type: 'Point',
        coordinates: [input.location.lng, input.location.lat],
        address: input.location.address || '',
        source: input.location.source,
        accuracyMeters: input.location.accuracyMeters,
      },
      reporterLocation: input.reporterLocation
        ? {
            coordinates: [input.reporterLocation.lng, input.reporterLocation.lat],
            accuracyMeters: input.reporterLocation.accuracyMeters,
            capturedAt: input.reporterLocation.capturedAt ? new Date(input.reporterLocation.capturedAt) : now,
          }
        : null,
      reportedBy: actor.id,
      assignedTeam: null,
      assignment: null,
      duplicateSuggestion: dup ? { ...dup, status: 'open', suggestedAt: now } : null,
      duplicateOf: null,
      crowdSummary: {
        confirmCount: 0,
        disputeCount: 0,
        confirmVoters: 0,
        disputeVoters: 0,
        wilsonConfirmLB: 0,
        wilsonDisputeLB: 0,
        updatedAt: null,
      },
      authorityVerification: { status: 'pending', decidedBy: null, decidedByRole: null, decidedAt: null, note: '' },
      aiAnalysis: {
        status: aiEnabled ? 'pending' : 'skipped',
        provider: aiEnabled ? 'gemini' : 'rules',
        model: rules.model,
        summary: rules.summary,
        suggestedSeverity: rules.suggestedSeverity,
        suggestedCategory: rules.suggestedCategory,
        confidence: rules.confidence,
        generatedAt: now,
        errorCode: null,
        attempts: 0,
      },
      attachments,
      resolution: null,
      idempotencyKey,
      timeline: [
        {
          eventType: 'created',
          fromStatus: null,
          toStatus: 'reported',
          actor: actor.id,
          actorRole: actor.role,
          at: now,
        },
        ...(dup
          ? [
              {
                eventType: 'duplicate_suggested',
                actor: null,
                actorRole: 'system',
                data: { candidateId: dup.candidateId, score: dup.score },
                at: now,
              },
            ]
          : []),
      ],
      isDemoData: false,
    };

    const derived = derive(baseState, { reporterReputation, now });
    // Flatten nested derived paths onto baseState
    baseState.severity = derived.severity;
    baseState.severityAssessment.source = derived['severityAssessment.source'];
    baseState.severityAssessment.sosFloor = derived['severityAssessment.sosFloor'];
    baseState.category = derived.category;
    baseState.verification = derived.verification;
    baseState.escalated = derived.escalated;
    baseState.resourcePlan = derived.resourcePlan;

    let doc;
    try {
      doc = await repo.create(baseState);
    } catch (err) {
      if (err?.code === 11000) {
        const replayedDoc = await repo.findByIdempotencyKey(actor.id, idempotencyKey);
        if (replayedDoc) return { result: replayedDoc, events: [], replayed: true };
      }
      throw err;
    }

    if (attachments.length > 0 && fileService) {
      await fileService
        .relinkBatch(
          attachments.map((a) => a.fileId),
          `incident:${doc._id}`
        )
        .catch(() => {});
    }

    if (aiEnabled && aiEnrichmentService) {
      aiEnrichmentService.schedule(doc._id);
    }

    const events = [buildEvent('incident.created', doc)];
    if (doc.escalated) events.push(buildEvent('incident.escalated', doc));
    if (dup) events.push(buildEvent('incident.duplicateSuggested', doc, { suggestion: dup }));

    return { result: doc, events, replayed: false };
  }

  async function transition(actor, id, { to, reason = null, resolution = null, expectedRevision } = {}) {
    const current = await repo.findById(id);
    if (!current) throw new NotFoundError('INCIDENT_NOT_FOUND', 'Incident not found');

    assertCan(actor, 'incident.transition', current);

    if (expectedRevision !== undefined && expectedRevision !== null && expectedRevision !== current.revision) {
      throw new ConflictError('STALE_REVISION', 'Incident was modified by another user', {
        details: { currentRevision: current.revision, currentStatus: current.status },
      });
    }

    const rule = assertTransitionAllowed(current, actor, to, 'transition', { reason, resolution });

    // T11: reopening resolved -> in_progress requires assigned team to still be eligible
    if (rule.id === 'T11') {
      const assignedId = idOf(current.assignedTeam);
      const team = assignedId
        ? await User.findById(assignedId).select('role accountStatus verification.status').lean()
        : null;
      if (!team || team.role !== 'rescue_team' || team.accountStatus !== 'active' || team.verification?.status !== 'approved') {
        throw new ConflictError('TEAM_NO_LONGER_ELIGIBLE', 'Assigned team is no longer eligible; reopen to acknowledged instead');
      }
    }

    const now = clock();
    const sets = { status: to };
    const nextState = { ...current, status: to };

    if (rule.id === 'T7' || rule.id === 'T8') {
      const resObj = {
        code: resolution.code,
        note: resolution.note ? String(resolution.note).trim() : '',
        by: actor.id,
        at: now,
      };
      sets.resolution = resObj;
      nextState.resolution = resObj;
    } else if (rule.id === 'T11') {
      sets.resolution = null;
      nextState.resolution = null;
    } else if (rule.id === 'T13') {
      sets.assignedTeam = null;
      sets.assignment = null;
      sets.resolution = null;
      nextState.assignedTeam = null;
      nextState.assignment = null;
      nextState.resolution = null;
    } else if (rule.id === 'T9') {
      sets.authorityVerification = {
        status: 'rejected',
        decidedBy: actor.id,
        decidedByRole: actor.role,
        decidedAt: now,
        note: String(reason).trim(),
      };
      nextState.authorityVerification = sets.authorityVerification;
    } else if (rule.id === 'T12') {
      sets['authorityVerification.status'] = 'pending';
      nextState.authorityVerification = { ...current.authorityVerification, status: 'pending' };
    }

    const reporterReputation = reputationService ? await reputationService.forUser(idOf(current.reportedBy)) : 0.5;
    const derived = derive(nextState, { reporterReputation, now });
    Object.assign(sets, derived);

    const timelineEntry = {
      eventType: rule.eventType,
      fromStatus: current.status,
      toStatus: to,
      actor: actor.id,
      actorRole: actor.role,
      reason: reason ? String(reason).trim() : null,
      data: resolution ? { resolutionCode: resolution.code } : undefined,
      at: now,
    };

    const updated = await repo.conditionalUpdate(
      id,
      { revision: current.revision, status: current.status },
      {
        $set: sets,
        $push: { timeline: { $each: [timelineEntry], $slice: -200 } },
        $inc: { revision: 1 },
      }
    );

    if (!updated) {
      const fresh = await repo.findById(id);
      if (fresh && fresh.status !== current.status) {
        throw new ConflictError('ILLEGAL_TRANSITION', 'Incident status changed before update could apply', {
          details: { currentStatus: fresh.status, currentRevision: fresh.revision },
        });
      }
      throw new ConflictError('STALE_REVISION', 'Incident was modified concurrently', {
        details: { currentRevision: fresh?.revision },
      });
    }

    const events = [
      buildEvent('incident.statusChanged', updated, { fromStatus: current.status, toStatus: to }),
    ];
    if (!current.escalated && updated.escalated) {
      events.push(buildEvent('incident.escalated', updated));
    }
    if (rule.id === 'T9' || rule.id === 'T12') {
      events.push(buildEvent('incident.verificationChanged', updated));
    }

    return { result: updated, events };
  }

  async function claim(actor, id, { expectedRevision } = {}) {
    assertCan(actor, 'incident.claim', null, { rescueSelfClaim: config.RESCUE_SELF_CLAIM !== false });

    const current = await repo.findById(id);
    if (!current) throw new NotFoundError('INCIDENT_NOT_FOUND', 'Incident not found');

    if (expectedRevision !== undefined && expectedRevision !== null && expectedRevision !== current.revision) {
      throw new ConflictError('STALE_REVISION', 'Incident was modified before claim', {
        details: { currentRevision: current.revision },
      });
    }

    assertTransitionAllowed(current, actor, 'dispatched', 'claim');

    const now = clock();
    const assignment = {
      method: 'claim',
      assignedBy: actor.id,
      assignedAt: now,
      previousTeam: null,
    };
    const nextState = { ...current, status: 'dispatched', assignedTeam: actor.id, assignment };
    const reporterReputation = reputationService ? await reputationService.forUser(idOf(current.reportedBy)) : 0.5;
    const derived = derive(nextState, { reporterReputation, now });

    // The workload limit (MAX_ACTIVE_ASSIGNMENTS) spans several incident documents, so a plain
    // count-then-update is racy: two claims by the same team on DIFFERENT incidents could both
    // pass the count. The count and the incident update therefore run in one transaction that
    // first writes the team's own User document (claimSeq). Concurrent claims by the same team
    // write-conflict on that document and are retried sequentially by withTransaction, so the
    // second claim re-counts after the first has committed.
    const { Incident } = models;
    const claimUpdate = {
      $set: {
        assignedTeam: actor.id,
        status: 'dispatched',
        assignment,
        ...derived,
      },
      $push: {
        timeline: {
          $each: [
            {
              eventType: 'claimed',
              fromStatus: current.status,
              toStatus: 'dispatched',
              actor: actor.id,
              actorRole: actor.role,
              at: now,
            },
          ],
          $slice: -200,
        },
      },
      $inc: { revision: 1 },
    };
    const claimFilter = { _id: id, assignedTeam: null, duplicateOf: null, status: { $in: ['reported', 'acknowledged'] } };
    const activeFilter = { assignedTeam: actor.id, status: { $in: ['dispatched', 'in_progress'] } };
    const limitError = (activeCount) =>
      new ConflictError('ASSIGNMENT_LIMIT_REACHED', `Cannot hold more than ${maxActiveAssignments} active assignments`, {
        details: { maxActiveAssignments, activeAssignments: activeCount },
      });

    let claimedRaw = null;
    const session = await Incident.startSession();
    try {
      await session.withTransaction(async () => {
        claimedRaw = null;
        await User.updateOne({ _id: actor.id }, { $inc: { claimSeq: 1 } }, { session });
        const activeCount = await Incident.countDocuments(activeFilter, { session });
        if (activeCount >= maxActiveAssignments) throw limitError(activeCount);
        claimedRaw = await Incident.findOneAndUpdate(claimFilter, claimUpdate, {
          returnDocument: 'after',
          runValidators: true,
          session,
        }).lean();
      });
    } catch (err) {
      // A standalone mongod (no replica set) cannot run transactions. Fall back to the plain
      // count-then-update so local development still works; the workload limit is then only
      // best-effort under concurrency (documented: use a replica set, as Atlas does).
      const noTxnSupport = err?.code === 20 || /Transaction numbers are only allowed/i.test(String(err?.message));
      if (!noTxnSupport) throw err;
      logger.warn?.('[incidentService] MongoDB transactions unavailable (standalone server); claim limit is best-effort');
      const activeCount = await Incident.countDocuments(activeFilter);
      if (activeCount >= maxActiveAssignments) throw limitError(activeCount);
      claimedRaw = await Incident.findOneAndUpdate(claimFilter, claimUpdate, { returnDocument: 'after', runValidators: true }).lean();
    } finally {
      await session.endSession();
    }

    const updated = claimedRaw ? await repo.findById(id) : null;

    if (!updated) {
      const fresh = await repo.findById(id);
      if (fresh?.assignedTeam) {
        const teamName = fresh.assignedTeam.organizationName || fresh.assignedTeam.name || 'Another team';
        throw new ConflictError('ALREADY_ASSIGNED', `Incident already assigned to ${teamName}`, {
          details: { assignedTeamName: teamName, currentRevision: fresh.revision },
        });
      }
      throw new ConflictError('ILLEGAL_TRANSITION', 'Incident is no longer available to claim', {
        details: { currentStatus: fresh?.status, currentRevision: fresh?.revision },
      });
    }

    return {
      result: updated,
      events: [
        buildEvent('incident.assigned', updated, { newTeamId: String(actor.id), previousTeamId: null }),
        buildEvent('incident.statusChanged', updated, { fromStatus: current.status, toStatus: 'dispatched' }),
      ],
    };
  }

  async function assign(actor, id, { teamId, reason = null, expectedRevision } = {}) {
    assertCan(actor, 'incident.assign');

    const team = await User.findById(teamId)
      .select('role accountStatus verification.status organizationName name')
      .lean();
    if (!team) throw new NotFoundError('TEAM_NOT_FOUND', 'Rescue team not found');
    if (team.role !== 'rescue_team' || team.accountStatus !== 'active' || team.verification?.status !== 'approved') {
      throw new ValidationError('TEAM_NOT_ELIGIBLE', 'Target user is not an active verified rescue team', { status: 422 });
    }

    const current = await repo.findById(id);
    if (!current) throw new NotFoundError('INCIDENT_NOT_FOUND', 'Incident not found');

    if (expectedRevision !== undefined && expectedRevision !== null && expectedRevision !== current.revision) {
      throw new ConflictError('STALE_REVISION', 'Incident was modified before assignment', {
        details: { currentRevision: current.revision },
      });
    }

    const previousTeamId = idOf(current.assignedTeam);
    if (previousTeamId && previousTeamId === String(teamId)) {
      throw new ConflictError('SAME_TEAM', 'Incident is already assigned to this team');
    }

    const targetStatus = previousTeamId ? current.status : 'dispatched';
    const rule = assertTransitionAllowed(current, actor, targetStatus, 'assign', { reason });

    const now = clock();
    const assignment = {
      method: 'eoc',
      assignedBy: actor.id,
      assignedAt: now,
      previousTeam: previousTeamId || null,
    };
    const nextState = { ...current, status: targetStatus, assignedTeam: teamId, assignment };
    const reporterReputation = reputationService ? await reputationService.forUser(idOf(current.reportedBy)) : 0.5;
    const derived = derive(nextState, { reporterReputation, now });

    const updated = await repo.conditionalUpdate(
      id,
      { revision: current.revision, status: current.status },
      {
        $set: {
          assignedTeam: teamId,
          status: targetStatus,
          assignment,
          ...derived,
        },
        $push: {
          timeline: {
            $each: [
              {
                eventType: rule.eventType,
                fromStatus: current.status,
                toStatus: targetStatus,
                actor: actor.id,
                actorRole: actor.role,
                reason: reason ? String(reason).trim() : null,
                data: { teamId: String(teamId), previousTeamId },
                at: now,
              },
            ],
            $slice: -200,
          },
        },
        $inc: { revision: 1 },
      }
    );

    if (!updated) {
      throw new ConflictError('STALE_REVISION', 'Incident was modified concurrently');
    }

    const events = [
      buildEvent('incident.assigned', updated, { newTeamId: String(teamId), previousTeamId }),
    ];
    if (current.status !== targetStatus) {
      events.push(buildEvent('incident.statusChanged', updated, { fromStatus: current.status, toStatus: targetStatus }));
    }
    return { result: updated, events };
  }

  async function unassign(actor, id, { reason, expectedRevision } = {}) {
    assertCan(actor, 'incident.assign');
    const current = await repo.findById(id);
    if (!current) throw new NotFoundError('INCIDENT_NOT_FOUND', 'Incident not found');

    if (expectedRevision !== undefined && expectedRevision !== null && expectedRevision !== current.revision) {
      throw new ConflictError('STALE_REVISION', 'Incident was modified before unassignment', {
        details: { currentRevision: current.revision },
      });
    }

    if (current.status === 'in_progress') {
      throw new ConflictError('INCIDENT_ACTIVE', 'Cannot unassign an in-progress incident; reassign it to another team instead');
    }

    assertTransitionAllowed(current, actor, 'acknowledged', 'unassign', { reason });
    const previousTeamId = idOf(current.assignedTeam);

    const now = clock();
    const nextState = { ...current, status: 'acknowledged', assignedTeam: null, assignment: null };
    const reporterReputation = reputationService ? await reputationService.forUser(idOf(current.reportedBy)) : 0.5;
    const derived = derive(nextState, { reporterReputation, now });

    const updated = await repo.conditionalUpdate(
      id,
      { revision: current.revision, status: 'dispatched' },
      {
        $set: {
          status: 'acknowledged',
          assignedTeam: null,
          assignment: null,
          ...derived,
        },
        $push: {
          timeline: {
            $each: [
              {
                eventType: 'unassigned',
                fromStatus: 'dispatched',
                toStatus: 'acknowledged',
                actor: actor.id,
                actorRole: actor.role,
                reason: String(reason).trim(),
                data: { previousTeamId },
                at: now,
              },
            ],
            $slice: -200,
          },
        },
        $inc: { revision: 1 },
      }
    );

    if (!updated) {
      throw new ConflictError('STALE_REVISION', 'Incident was modified concurrently');
    }

    return {
      result: updated,
      events: [
        buildEvent('incident.assigned', updated, { newTeamId: null, previousTeamId }),
        buildEvent('incident.statusChanged', updated, { fromStatus: 'dispatched', toStatus: 'acknowledged' }),
      ],
    };
  }

  async function decideAuthority(actor, id, { decision, note = '', expectedRevision } = {}) {
    const current = await repo.findById(id);
    if (!current) throw new NotFoundError('INCIDENT_NOT_FOUND', 'Incident not found');

    if (decision === 'rejected') {
      assertCan(actor, 'incident.authorityReject', current);
      if (!note || String(note).trim().length < 5) {
        throw new ValidationError('REASON_REQUIRED', 'A rejection note of at least 5 characters is required');
      }
    } else {
      assertCan(actor, 'incident.authorityConfirm', current);
    }

    if (expectedRevision !== undefined && expectedRevision !== null && expectedRevision !== current.revision) {
      throw new ConflictError('STALE_REVISION', 'Incident was modified before authority decision', {
        details: { currentRevision: current.revision },
      });
    }

    const isRescue = actor.role === 'rescue_team';
    if (isRescue && !['dispatched', 'in_progress'].includes(current.status)) {
      throw new ConflictError('ILLEGAL_TRANSITION', 'Rescue team can only confirm dispatched or in-progress incidents');
    }

    if (decision === 'confirmed') {
      if (current.status === 'merged') {
        throw new ConflictError('ILLEGAL_TRANSITION', 'Cannot confirm a merged incident');
      }
      if (current.status === 'rejected') {
        throw new ConflictError('ILLEGAL_TRANSITION', 'Restore the rejected incident before confirming it');
      }
    } else if (decision === 'rejected') {
      if (['dispatched', 'in_progress'].includes(current.status)) {
        throw new ConflictError('INCIDENT_ACTIVE', 'Unassign the active rescue team before rejecting the incident');
      }
      if (current.status === 'resolved') {
        throw new ConflictError('INCIDENT_CLOSED', 'Cannot reject a resolved incident');
      }
      if (!['reported', 'acknowledged'].includes(current.status)) {
        throw new ConflictError('ILLEGAL_TRANSITION', `Cannot reject incident in status ${current.status}`);
      }
    }

    const now = clock();
    const nextStatus = decision === 'rejected' ? 'rejected' : current.status;
    const authVer = {
      status: decision,
      decidedBy: actor.id,
      decidedByRole: actor.role,
      decidedAt: now,
      note: String(note || '').trim(),
    };
    const nextState = { ...current, status: nextStatus, authorityVerification: authVer };
    const reporterReputation = reputationService ? await reputationService.forUser(idOf(current.reportedBy)) : 0.5;
    const derived = derive(nextState, { reporterReputation, now });

    const timelineEntries = [
      {
        eventType: 'authority_decision',
        fromStatus: current.status,
        toStatus: nextStatus,
        actor: actor.id,
        actorRole: actor.role,
        reason: authVer.note || null,
        data: { decision },
        at: now,
      },
    ];
    if (decision === 'rejected') {
      timelineEntries.push({
        eventType: 'status_changed',
        fromStatus: current.status,
        toStatus: 'rejected',
        actor: actor.id,
        actorRole: actor.role,
        reason: authVer.note,
        at: now,
      });
    }

    const updated = await repo.conditionalUpdate(
      id,
      { revision: current.revision, status: current.status },
      {
        $set: {
          status: nextStatus,
          authorityVerification: authVer,
          ...derived,
        },
        $push: { timeline: { $each: timelineEntries, $slice: -200 } },
        $inc: { revision: 1 },
      }
    );

    if (!updated) {
      throw new ConflictError('STALE_REVISION', 'Incident was modified concurrently');
    }

    const events = [buildEvent('incident.verificationChanged', updated)];
    if (nextStatus !== current.status) {
      events.push(buildEvent('incident.statusChanged', updated, { fromStatus: current.status, toStatus: nextStatus }));
    }
    return { result: updated, events };
  }

  async function overrideSeverity(actor, id, { severity, reason, expectedRevision }) {
    assertCan(actor, 'incident.overrideSeverity');
    const current = await repo.findById(id);
    if (!current) throw new NotFoundError('INCIDENT_NOT_FOUND', 'Incident not found');
    if (expectedRevision !== current.revision) {
      throw new ConflictError('STALE_REVISION', 'Incident was modified concurrently', {
        details: { currentRevision: current.revision },
      });
    }

    const now = clock();
    const override = { value: severity, by: actor.id, at: now, reason: String(reason).trim() };
    const nextState = {
      ...current,
      severityAssessment: { ...current.severityAssessment, override },
    };
    const reporterReputation = reputationService ? await reputationService.forUser(idOf(current.reportedBy)) : 0.5;
    const derived = derive(nextState, { reporterReputation, now });

    const updated = await repo.conditionalUpdate(
      id,
      { revision: current.revision },
      {
        $set: {
          'severityAssessment.override': override,
          ...derived,
        },
        $push: {
          timeline: {
            $each: [
              {
                eventType: 'severity_overridden',
                actor: actor.id,
                actorRole: actor.role,
                reason: override.reason,
                data: { from: current.severity, to: severity },
                at: now,
              },
            ],
            $slice: -200,
          },
        },
        $inc: { revision: 1 },
      }
    );

    if (!updated) throw new ConflictError('STALE_REVISION', 'Incident was modified concurrently');

    const events = [buildEvent('incident.updated', updated, { changes: ['severity'] })];
    if (!current.escalated && updated.escalated) events.push(buildEvent('incident.escalated', updated));
    return { result: updated, events };
  }

  async function overrideCategory(actor, id, { category, reason, expectedRevision }) {
    assertCan(actor, 'incident.overrideCategory');
    const current = await repo.findById(id);
    if (!current) throw new NotFoundError('INCIDENT_NOT_FOUND', 'Incident not found');
    if (expectedRevision !== current.revision) {
      throw new ConflictError('STALE_REVISION', 'Incident was modified concurrently', {
        details: { currentRevision: current.revision },
      });
    }

    const now = clock();
    const override = { value: category, by: actor.id, at: now, reason: String(reason).trim() };
    const nextState = {
      ...current,
      categoryAssessment: { ...current.categoryAssessment, override },
    };
    const reporterReputation = reputationService ? await reputationService.forUser(idOf(current.reportedBy)) : 0.5;
    const derived = derive(nextState, { reporterReputation, now });

    const updated = await repo.conditionalUpdate(
      id,
      { revision: current.revision },
      {
        $set: {
          'categoryAssessment.override': override,
          ...derived,
        },
        $push: {
          timeline: {
            $each: [
              {
                eventType: 'category_overridden',
                actor: actor.id,
                actorRole: actor.role,
                reason: override.reason,
                data: { from: current.category, to: category },
                at: now,
              },
            ],
            $slice: -200,
          },
        },
        $inc: { revision: 1 },
      }
    );

    if (!updated) throw new ConflictError('STALE_REVISION', 'Incident was modified concurrently');
    return {
      result: updated,
      events: [buildEvent('incident.updated', updated, { changes: ['category'] })],
    };
  }

  async function dismissDuplicate(actor, id, { reason, expectedRevision }) {
    assertCan(actor, 'incident.merge');
    const current = await repo.findById(id);
    if (!current) throw new NotFoundError('INCIDENT_NOT_FOUND', 'Incident not found');
    if (expectedRevision !== undefined && expectedRevision !== current.revision) {
      throw new ConflictError('STALE_REVISION', 'Incident was modified concurrently');
    }
    if (!current.duplicateSuggestion || current.duplicateSuggestion.status !== 'open') {
      throw new ConflictError('CONFLICT', 'No open duplicate suggestion to dismiss');
    }

    const now = clock();
    const updated = await repo.conditionalUpdate(
      id,
      { revision: current.revision, 'duplicateSuggestion.status': 'open' },
      {
        $set: {
          'duplicateSuggestion.status': 'dismissed',
          'duplicateSuggestion.decidedBy': actor.id,
          'duplicateSuggestion.decidedAt': now,
          'duplicateSuggestion.reason': String(reason).trim(),
        },
        $push: {
          timeline: {
            $each: [
              {
                eventType: 'duplicate_dismissed',
                actor: actor.id,
                actorRole: actor.role,
                reason: String(reason).trim(),
                data: { candidateId: current.duplicateSuggestion.candidateId },
                at: now,
              },
            ],
            $slice: -200,
          },
        },
        $inc: { revision: 1 },
      }
    );

    if (!updated) throw new ConflictError('STALE_REVISION', 'Incident was modified concurrently');
    return {
      result: updated,
      events: [buildEvent('incident.updated', updated, { changes: ['duplicateSuggestion'] })],
    };
  }

  async function merge(actor, sourceId, { targetId, reason, expectedRevision }) {
    assertCan(actor, 'incident.merge');
    const [source, target, linkedCount] = await Promise.all([
      repo.findById(sourceId),
      repo.findById(targetId),
      repo.countLinkedReports(sourceId),
    ]);

    if (!source) throw new NotFoundError('INCIDENT_NOT_FOUND', 'Source incident not found');
    if (!target) throw new NotFoundError('TARGET_NOT_FOUND', 'Target incident not found');

    if (expectedRevision !== source.revision) {
      throw new ConflictError('STALE_REVISION', 'Source incident was modified concurrently', {
        details: { currentRevision: source.revision },
      });
    }

    assertMergeRules(source, target, linkedCount > 0);
    assertTransitionAllowed(source, actor, 'merged', 'merge', { reason });

    const now = clock();
    const nextState = { ...source, status: 'merged', duplicateOf: target._id };
    const reporterReputation = reputationService ? await reputationService.forUser(idOf(source.reportedBy)) : 0.5;
    const derived = derive(nextState, { reporterReputation, now });

    const sets = {
      status: 'merged',
      duplicateOf: target._id,
      ...derived,
    };
    if (source.duplicateSuggestion?.status === 'open') {
      sets['duplicateSuggestion.status'] =
        String(source.duplicateSuggestion.candidateId) === String(target._id) ? 'confirmed' : 'dismissed';
      sets['duplicateSuggestion.decidedBy'] = actor.id;
      sets['duplicateSuggestion.decidedAt'] = now;
    }

    const sourceFilter = {
      revision: source.revision,
      status: { $in: ['reported', 'acknowledged'] },
      duplicateOf: null,
    };
    const mergeUpdate = {
      $set: sets,
      $push: {
        timeline: {
          $each: [
            {
              eventType: 'merged',
              fromStatus: source.status,
              toStatus: 'merged',
              actor: actor.id,
              actorRole: actor.role,
              reason: String(reason).trim(),
              data: { targetId: target._id },
              at: now,
            },
          ],
          $slice: -200,
        },
      },
      $inc: { revision: 1 },
    };

    // QA-35: the source write and a lock write on the target run in one transaction. Crossed
    // merges (A->B and B->A) then write the same two documents and conflict, and the retried
    // transaction sees the other side already merged. Previously each request only wrote its own
    // source; the post-write re-check below could miss the race when its rollback lost to a
    // concurrent revision bump (e.g. AI enrichment), leaving A and B merged into each other.
    const { Incident } = models;
    const targetLockFilter = {
      _id: target._id,
      duplicateOf: null,
      status: { $nin: ['merged', 'rejected'] },
    };
    let updated = null;
    const session = await Incident.startSession();
    try {
      let wrote = false;
      await session.withTransaction(async () => {
        wrote = false;
        const linkedNow = await Incident.countDocuments({ duplicateOf: source._id }, { session });
        if (linkedNow > 0) throw new ConflictError('HAS_LINKED_REPORTS', 'Source incident has linked reports');
        const lock = await Incident.updateOne(targetLockFilter, { $inc: { mergeSeq: 1 } }, { session });
        if (lock.matchedCount !== 1) throw new ConflictError('INVALID_MERGE_TARGET', 'Merge target changed concurrently');
        const res = await Incident.findOneAndUpdate({ _id: sourceId, ...sourceFilter }, mergeUpdate, {
          returnDocument: 'after',
          runValidators: true,
          session,
        }).lean();
        wrote = Boolean(res);
        if (!wrote) throw new ConflictError('STALE_REVISION', 'Source incident changed before merge completed');
      });
      updated = wrote ? await repo.findById(sourceId) : null;
    } catch (err) {
      const noTxnSupport = err?.code === 20 || /Transaction numbers are only allowed/i.test(String(err?.message));
      if (!noTxnSupport) throw err;
      logger.warn?.('[incidentService] MongoDB transactions unavailable (standalone server); merge uses re-check and rollback only');
      updated = await repo.conditionalUpdate(sourceId, sourceFilter, mergeUpdate);
    } finally {
      await session.endSession();
    }

    if (!updated) {
      throw new ConflictError('STALE_REVISION', 'Source incident changed before merge completed');
    }

    // Re-validate target after source write (guards crossed merges CT-06)
    const [targetNow, postLinked] = await Promise.all([
      repo.findById(targetId),
      repo.countLinkedReports(sourceId),
    ]);
    if (
      !targetNow ||
      targetNow.duplicateOf != null ||
      ['merged', 'rejected'].includes(targetNow.status) ||
      postLinked > 0
    ) {
      const rollbackState = { ...updated, status: source.status, duplicateOf: null };
      const rollbackDerived = derive(rollbackState, { reporterReputation, now });
      await repo.conditionalUpdate(
        sourceId,
        { revision: updated.revision },
        {
          $set: { status: source.status, duplicateOf: null, ...rollbackDerived },
          $push: {
            timeline: {
              $each: [
                {
                  eventType: 'unmerged',
                  fromStatus: 'merged',
                  toStatus: source.status,
                  actor: null,
                  actorRole: 'system',
                  reason: 'automatic rollback: target changed concurrently',
                  at: now,
                },
              ],
              $slice: -200,
            },
          },
          $inc: { revision: 1 },
        }
      );
      throw new ConflictError(
        postLinked > 0 ? 'HAS_LINKED_REPORTS' : 'INVALID_MERGE_TARGET',
        'Merge target changed concurrently'
      );
    }

    // Best-effort linked_report entry on target
    await repo
      .updateOne(
        { _id: targetId },
        {
          $push: {
            timeline: {
              $each: [
                {
                  eventType: 'linked_report',
                  actor: actor.id,
                  actorRole: actor.role,
                  data: { sourceId: updated._id },
                  at: now,
                },
              ],
              $slice: -200,
            },
          },
          $inc: { revision: 1 },
        }
      )
      .catch(() => {});

    return {
      result: updated,
      events: [
        buildEvent('incident.merged', updated, { targetIncident: targetNow }),
        buildEvent('incident.statusChanged', updated, { fromStatus: source.status, toStatus: 'merged' }),
      ],
    };
  }

  async function unmerge(actor, id, { reason, expectedRevision }) {
    assertCan(actor, 'incident.merge');
    const current = await repo.findById(id);
    if (!current) throw new NotFoundError('INCIDENT_NOT_FOUND', 'Incident not found');
    if (expectedRevision !== current.revision) {
      throw new ConflictError('STALE_REVISION', 'Incident was modified concurrently', {
        details: { currentRevision: current.revision },
      });
    }

    assertTransitionAllowed(current, actor, 'reported', 'unmerge', { reason });
    const now = clock();
    const nextState = { ...current, status: 'reported', duplicateOf: null };
    const reporterReputation = reputationService ? await reputationService.forUser(idOf(current.reportedBy)) : 0.5;
    const derived = derive(nextState, { reporterReputation, now });

    const updated = await repo.conditionalUpdate(
      id,
      { revision: current.revision, status: 'merged' },
      {
        $set: {
          status: 'reported',
          duplicateOf: null,
          ...derived,
        },
        $push: {
          timeline: {
            $each: [
              {
                eventType: 'unmerged',
                fromStatus: 'merged',
                toStatus: 'reported',
                actor: actor.id,
                actorRole: actor.role,
                reason: String(reason).trim(),
                data: { previousTargetId: current.duplicateOf },
                at: now,
              },
            ],
            $slice: -200,
          },
        },
        $inc: { revision: 1 },
      }
    );

    if (!updated) throw new ConflictError('STALE_REVISION', 'Incident was modified concurrently');

    return {
      result: updated,
      events: [buildEvent('incident.statusChanged', updated, { fromStatus: 'merged', toStatus: 'reported' })],
    };
  }

  // Optimistic recompute loop. `mutate` may be async and is called AFTER reading the current
  // revision, so any data it gathers (e.g. the vote aggregate) is at least as new as that
  // revision; the update only applies if the revision is unchanged, otherwise it retries.
  async function recompute(incidentId, mutate, maxAttempts = 3) {
    const now = clock();
    for (let attempt = 1; attempt <= maxAttempts; attempt += 1) {
      const cur = await repo.findById(incidentId);
      if (!cur) throw new NotFoundError('INCIDENT_NOT_FOUND', 'Incident not found');

      const rawPatch = await mutate(cur);
      if (rawPatch === null || rawPatch === undefined) return { result: cur, events: [] };

      const { _timelineEntry: timelineEntry, _filter: extraFilter, ...patch } = rawPatch;

      const nextState = { ...cur, ...patch };
      const reporterReputation = reputationService ? await reputationService.forUser(idOf(cur.reportedBy)) : 0.5;
      const derived = derive(nextState, { reporterReputation, now });

      const updateOps = {
        $set: { ...patch, ...derived },
        $inc: { revision: 1 },
      };
      if (timelineEntry) {
        updateOps.$push = { timeline: { $each: [timelineEntry], $slice: -200 } };
      }

      const updated = await repo.conditionalUpdate(
        incidentId,
        { revision: cur.revision, ...(extraFilter || {}) },
        updateOps
      );

      if (updated) {
        const events = [buildEvent('incident.updated', updated, { changes: Object.keys(patch) })];
        if (cur.verification?.trustState !== updated.verification?.trustState) {
          events.push(buildEvent('incident.verificationChanged', updated));
        }
        if (!cur.escalated && updated.escalated) {
          events.push(buildEvent('incident.escalated', updated));
        }
        return { result: updated, events };
      }
    }

    logger.warn?.({ incidentId }, 'crowdSummaryStale');
    return { result: null, events: [] };
  }

  async function applyEnrichment(incidentId, analysis) {
    const now = clock();
    for (let attempt = 1; attempt <= 3; attempt += 1) {
      const cur = await repo.findById(incidentId);
      if (!cur || cur.aiAnalysis?.status !== 'pending') return { result: cur, events: [] };

      const nextAi = {
        ...cur.aiAnalysis,
        status: analysis.status,
        provider: analysis.provider || cur.aiAnalysis?.provider || 'gemini',
        model: analysis.model || cur.aiAnalysis?.model || null,
        summary: analysis.summary || cur.aiAnalysis?.summary || '',
        suggestedSeverity: analysis.suggestedSeverity || cur.aiAnalysis?.suggestedSeverity || null,
        suggestedCategory: analysis.suggestedCategory || cur.aiAnalysis?.suggestedCategory || null,
        confidence: analysis.confidence ?? cur.aiAnalysis?.confidence ?? 50,
        generatedAt: analysis.generatedAt || now,
        errorCode: analysis.errorCode || null,
        attempts: (cur.aiAnalysis?.attempts || 0) + 1,
        latencyMs: analysis.latencyMs ?? null,
      };

      const nextSeverityAssessment = { ...cur.severityAssessment };
      let severityRaised = false;
      if (
        analysis.status === 'completed' &&
        analysis.suggestedSeverity &&
        rank(analysis.suggestedSeverity) > rank(cur.severityAssessment?.suggested)
      ) {
        nextSeverityAssessment.suggested = analysis.suggestedSeverity;
        nextSeverityAssessment.suggestedBy = 'ai';
        severityRaised = true;
      }

      const nextCategoryAssessment = { ...cur.categoryAssessment };
      if (analysis.status === 'completed' && !nextCategoryAssessment.suggested && analysis.suggestedCategory) {
        nextCategoryAssessment.suggested = analysis.suggestedCategory;
      }

      const nextState = {
        ...cur,
        aiAnalysis: nextAi,
        severityAssessment: nextSeverityAssessment,
        categoryAssessment: nextCategoryAssessment,
      };
      const reporterReputation = reputationService ? await reputationService.forUser(idOf(cur.reportedBy)) : 0.5;
      const derived = derive(nextState, { reporterReputation, now });

      const updated = await repo.conditionalUpdate(
        incidentId,
        { revision: cur.revision, 'aiAnalysis.status': 'pending' },
        {
          $set: {
            aiAnalysis: nextAi,
            severityAssessment: {
              ...nextSeverityAssessment,
              source: derived['severityAssessment.source'],
              sosFloor: derived['severityAssessment.sosFloor'],
            },
            categoryAssessment: nextCategoryAssessment,
            severity: derived.severity,
            category: derived.category,
            verification: derived.verification,
            escalated: derived.escalated,
            resourcePlan: derived.resourcePlan,
          },
          $push: {
            timeline: {
              $each: [
                {
                  eventType: 'ai_enriched',
                  actor: null,
                  actorRole: 'system',
                  data: { outcome: analysis.status, severityRaised },
                  at: now,
                },
              ],
              $slice: -200,
            },
          },
          $inc: { revision: 1 },
        }
      );

      if (updated) {
        const events = [buildEvent('incident.updated', updated, { changes: ['aiAnalysis', 'severity', 'verification'] })];
        if (!cur.escalated && updated.escalated) {
          events.push(buildEvent('incident.escalated', updated));
        }
        return { result: updated, events };
      }
    }
    return { result: null, events: [] };
  }

  return {
    create,
    transition,
    claim,
    assign,
    unassign,
    decideAuthority,
    overrideSeverity,
    overrideCategory,
    dismissDuplicate,
    merge,
    unmerge,
    recompute,
    applyEnrichment,
  };
}

module.exports = { createIncidentService };
