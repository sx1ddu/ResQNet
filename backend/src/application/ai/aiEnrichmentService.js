function createAiEnrichmentService({
  models,
  classifier,
  incidentService,
  eventPublisher = null,
  config = {},
  logger = console,
  clock = () => new Date(),
}) {
  const { Incident } = models;
  const maxConcurrency = config.AI_MAX_CONCURRENCY || 2;
  const maxQueue = 50;
  const dailyLimit = config.AI_DAILY_LIMIT ?? 500;

  const queue = [];
  let running = 0;
  let stopped = false;
  let sweepTimer = null;
  let dailyCount = 0;
  let dailyDay = '';

  function checkAndConsumeDailyBudget() {
    const today = clock().toISOString().slice(0, 10);
    if (today !== dailyDay) {
      dailyDay = today;
      dailyCount = 0;
    }
    if (dailyCount >= dailyLimit) return false;
    dailyCount += 1;
    return true;
  }

  function hasBudgetRemaining() {
    const today = clock().toISOString().slice(0, 10);
    if (today !== dailyDay) return dailyLimit > 0;
    return dailyCount < dailyLimit;
  }

  async function processOne(incidentId) {
    if (stopped || !classifier?.gemini) return;
    const started = Date.now();
    try {
      const incident = await Incident.findById(incidentId)
        .select('title description type aiAnalysis.status revision')
        .lean();
      if (!incident || incident.aiAnalysis?.status !== 'pending') return;

      if (!checkAndConsumeDailyBudget()) {
        const res = await incidentService.applyEnrichment(incidentId, {
          status: 'skipped',
          errorCode: 'AI_DAILY_BUDGET_EXCEEDED',
          provider: 'gemini',
          model: classifier.gemini.model,
        });
        if (res?.events?.length && eventPublisher) eventPublisher.publish(res.events);
        return;
      }

      const result = await classifier.gemini.classify({
        title: incident.title,
        description: incident.description,
        type: incident.type,
      });

      const res = await incidentService.applyEnrichment(incidentId, {
        status: 'completed',
        provider: 'gemini',
        model: result.model,
        summary: result.summary,
        suggestedSeverity: result.suggestedSeverity,
        suggestedCategory: result.suggestedCategory,
        confidence: result.confidence,
        generatedAt: clock(),
        latencyMs: Date.now() - started,
      });
      if (res?.events?.length && eventPublisher) eventPublisher.publish(res.events);
    } catch (err) {
      const errorCode = err?.code || 'AI_NETWORK';
      logger.warn?.({ incidentId: String(incidentId), errorCode }, '[aiEnrichment] Enrichment failed');
      const res = await incidentService
        .applyEnrichment(incidentId, {
          status: 'failed',
          provider: 'gemini',
          model: classifier?.gemini?.model || null,
          errorCode,
          generatedAt: clock(),
          latencyMs: Date.now() - started,
        })
        .catch(() => null);
      if (res?.events?.length && eventPublisher) eventPublisher.publish(res.events);
    }
  }

  function pump() {
    while (!stopped && running < maxConcurrency && queue.length > 0) {
      const id = queue.shift();
      running += 1;
      processOne(id).finally(() => {
        running -= 1;
        pump();
      });
    }
  }

  function schedule(incidentId) {
    if (stopped || !classifier?.isAiEnabled) return false;
    if (queue.length >= maxQueue) {
      incidentService
        .applyEnrichment(incidentId, {
          status: 'skipped',
          errorCode: 'AI_QUEUE_FULL',
          provider: 'gemini',
          model: classifier?.gemini?.model || null,
        })
        .catch(() => {});
      return false;
    }
    queue.push(incidentId);
    pump();
    return true;
  }

  async function sweep() {
    if (stopped || !classifier?.isAiEnabled) return 0;
    const cutoff = new Date(clock().getTime() - 2 * 60 * 1000);
    const stuck = await Incident.find({
      'aiAnalysis.status': 'pending',
      createdAt: { $lt: cutoff },
    })
      .select('_id aiAnalysis.attempts')
      .limit(20)
      .lean();

    for (const item of stuck) {
      if ((item.aiAnalysis?.attempts || 0) >= 1) {
        await incidentService.applyEnrichment(item._id, {
          status: 'failed',
          errorCode: 'AI_ABANDONED',
          provider: 'gemini',
        });
      } else {
        schedule(item._id);
      }
    }
    return stuck.length;
  }

  let bootSweepTimer = null;
  function startSweep({ initialDelayMs = 30 * 1000 } = {}) {
    if (sweepTimer) return;
    sweepTimer = setInterval(() => {
      sweep().catch(() => {});
    }, 10 * 60 * 1000);
    sweepTimer.unref?.();
    // Recover incidents left 'pending' by a restart (the in-memory queue does not survive it).
    bootSweepTimer = setTimeout(() => {
      sweep().catch(() => {});
    }, initialDelayMs);
    bootSweepTimer.unref?.();
  }

  async function stop() {
    stopped = true;
    if (sweepTimer) {
      clearInterval(sweepTimer);
      sweepTimer = null;
    }
    if (bootSweepTimer) {
      clearTimeout(bootSweepTimer);
      bootSweepTimer = null;
    }
    queue.length = 0;
  }

  return { schedule, sweep, startSweep, stop, hasBudgetRemaining, checkAndConsumeDailyBudget };
}

module.exports = { createAiEnrichmentService };
