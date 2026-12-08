const { assertCan } = require('../../domain/identity/permissions');

const DISCLAIMER = 'Automated suggestion. Your own assessment of urgency is what we use.';

function createClassificationService({ classifier, rateLimitService = null, aiEnrichmentService = null }) {
  async function preview(actor, { title, description, type = 'incident_report' }) {
    assertCan(actor, 'ai.classify');
    if (rateLimitService) {
      rateLimitService.checkLimit(`ai:classify:10m:${actor.id}`, 20, 10 * 60 * 1000);
    }

    const rulesResult = await classifier.classifyLocal({ title, description, type });

    if (
      classifier.isAiEnabled &&
      classifier.gemini &&
      (!aiEnrichmentService || aiEnrichmentService.hasBudgetRemaining())
    ) {
      try {
        if (!aiEnrichmentService || aiEnrichmentService.checkAndConsumeDailyBudget()) {
          const aiRes = await classifier.gemini.classify(
            { title, description, type },
            { signal: AbortSignal.timeout(3000) }
          );
          return { ...aiRes, disclaimer: DISCLAIMER };
        }
      } catch {
        // Fallback to rules seamlessly
      }
    }

    return { ...rulesResult, disclaimer: DISCLAIMER };
  }

  return { preview, DISCLAIMER };
}

module.exports = { createClassificationService, DISCLAIMER };
