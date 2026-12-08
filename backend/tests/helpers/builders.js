const { randomUUID } = require('node:crypto');

function buildIncidentPayload(overrides = {}) {
  return {
    type: 'incident_report',
    title: 'Flooded street near main junction',
    description: 'Water level has reached waist height and traffic is blocked near the station.',
    category: 'flood',
    reportedSeverity: 'high',
    location: {
      lng: 72.8339,
      lat: 19.0016,
      address: 'Hindmata Junction, Mumbai',
      source: 'pin',
    },
    ...overrides,
  };
}

function newIdempotencyKey() {
  return randomUUID();
}

module.exports = { buildIncidentPayload, newIdempotencyKey };
