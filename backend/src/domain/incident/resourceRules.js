const RULES_VERSION = 1;

const RESOURCE_RULES = Object.freeze({
  flood: {
    critical: {
      resources: [
        { name: 'Ambulances', qty: 3 },
        { name: 'Rescue boats', qty: 2 },
        { name: 'Police unit', qty: 1 },
        { name: 'Temporary shelter', qty: 1 },
      ],
      etaMinutes: 15,
    },
    high: {
      resources: [
        { name: 'Ambulance', qty: 1 },
        { name: 'Rescue boat', qty: 1 },
        { name: 'Police patrol', qty: 1 },
      ],
      etaMinutes: 20,
    },
    medium: { resources: [{ name: 'Field assessment team', qty: 1 }], etaMinutes: 30 },
    low: { resources: [{ name: 'Advisory notice', qty: 1 }], etaMinutes: 45 },
  },
  fire: {
    critical: {
      resources: [
        { name: 'Fire trucks', qty: 2 },
        { name: 'Ambulances', qty: 2 },
        { name: 'Police unit', qty: 1 },
        { name: 'Evacuation team', qty: 1 },
      ],
      etaMinutes: 10,
    },
    high: {
      resources: [
        { name: 'Fire truck', qty: 1 },
        { name: 'Ambulance', qty: 1 },
      ],
      etaMinutes: 15,
    },
    medium: { resources: [{ name: 'Fire safety inspection team', qty: 1 }], etaMinutes: 30 },
    low: { resources: [{ name: 'Advisory notice', qty: 1 }], etaMinutes: 45 },
  },
  structural: {
    critical: {
      resources: [
        { name: 'Search & rescue team', qty: 1 },
        { name: 'Heavy machinery unit', qty: 1 },
        { name: 'Ambulances', qty: 2 },
        { name: 'Police unit', qty: 1 },
      ],
      etaMinutes: 20,
    },
    high: {
      resources: [
        { name: 'Structural engineer', qty: 1 },
        { name: 'Ambulance', qty: 1 },
      ],
      etaMinutes: 25,
    },
    medium: { resources: [{ name: 'Field assessment team', qty: 1 }], etaMinutes: 35 },
    low: { resources: [{ name: 'Advisory notice', qty: 1 }], etaMinutes: 45 },
  },
  earthquake: {
    critical: {
      resources: [
        { name: 'Search & rescue team', qty: 2 },
        { name: 'Heavy machinery unit', qty: 1 },
        { name: 'Ambulances', qty: 3 },
        { name: 'Temporary shelter', qty: 1 },
      ],
      etaMinutes: 20,
    },
    high: {
      resources: [
        { name: 'Search & rescue team', qty: 1 },
        { name: 'Ambulance', qty: 1 },
      ],
      etaMinutes: 25,
    },
    medium: { resources: [{ name: 'Field assessment team', qty: 1 }], etaMinutes: 35 },
    low: { resources: [{ name: 'Advisory notice', qty: 1 }], etaMinutes: 45 },
  },
  medical: {
    critical: {
      resources: [
        { name: 'Ambulances', qty: 2 },
        { name: 'Paramedic team', qty: 1 },
      ],
      etaMinutes: 8,
    },
    high: {
      resources: [
        { name: 'Ambulance', qty: 1 },
        { name: 'Paramedic team', qty: 1 },
      ],
      etaMinutes: 12,
    },
    medium: { resources: [{ name: 'Ambulance', qty: 1 }], etaMinutes: 20 },
    low: { resources: [{ name: 'Advisory notice', qty: 1 }], etaMinutes: 30 },
  },
  other: {
    critical: {
      resources: [
        { name: 'Field assessment team', qty: 1 },
        { name: 'Police unit', qty: 1 },
      ],
      etaMinutes: 20,
    },
    high: { resources: [{ name: 'Field assessment team', qty: 1 }], etaMinutes: 25 },
    medium: { resources: [{ name: 'Field assessment team', qty: 1 }], etaMinutes: 35 },
    low: { resources: [{ name: 'Advisory notice', qty: 1 }], etaMinutes: 45 },
  },
});

function resourcePlanFor(category = 'other', severity = 'medium') {
  const cat = RESOURCE_RULES[category] ? category : 'other';
  const table = RESOURCE_RULES[cat];
  const sev = table[severity] ? severity : 'medium';
  const row = table[sev];
  return {
    resources: row.resources.map((r) => ({ ...r })),
    etaMinutes: row.etaMinutes,
    basis: { category: cat, severity: sev },
    rulesVersion: RULES_VERSION,
  };
}

module.exports = { RESOURCE_RULES, RULES_VERSION, resourcePlanFor };
