const { assertCan } = require('../../domain/identity/permissions');
const { AUTHORITY } = require('../../domain/identity/roles');
const { parseEocQuery } = require('../../domain/assistant/queryParser');
const { adviceFor } = require('../../domain/assistant/citizenAdvice');

function createAssistantService({
  incidentQueryService,
  facilityQueryService,
  incidentPresenter,
  facilityPresenter,
  rateLimitService = null,
}) {
  async function reply(actor, { message, location = null }) {
    assertCan(actor, 'assistant.use');
    if (rateLimitService) {
      rateLimitService.checkLimit(`assistant:10m:${actor.id}`, 30, 10 * 60 * 1000);
    }

    if (AUTHORITY.includes(actor.role) || actor.role === 'rescue_team') {
      const filters = parseEocQuery(message);
      const scope = AUTHORITY.includes(actor.role) ? 'all' : 'assigned';
      const page = await incidentQueryService.listForActor(actor, {
        scope,
        filters,
        limit: 10,
      });
      const view = AUTHORITY.includes(actor.role) ? 'eoc' : 'responder';
      const incidents = page.items.map((inc) => incidentPresenter.present(view, inc, actor));

      return {
        mode: 'incident_query',
        filters,
        reply:
          incidents.length > 0
            ? `Found ${incidents.length} matching incident(s) in your ${scope} scope.`
            : `No incidents matched your query in your ${scope} scope.`,
        incidents,
      };
    }

    const { category, advice } = adviceFor(message);
    const coords = location ? [location.lng, location.lat] : null;
    const shelters = await facilityQueryService.nearestAvailable({
      coordinates: coords,
      type: 'shelter',
      limit: 3,
    });
    const presentedShelters = shelters.map((f) => facilityPresenter.present('public', f));

    return {
      mode: 'citizen_guidance',
      category,
      reply: advice,
      shelters: presentedShelters,
      disclaimer: 'For life-threatening emergencies, contact official emergency services (112) immediately.',
    };
  }

  return { reply };
}

module.exports = { createAssistantService };
