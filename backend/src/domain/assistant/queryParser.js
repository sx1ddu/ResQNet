const { CATEGORIES, LEVELS, STATUSES, OPEN_STATUSES } = require('../incident/incident.constants');

const PHRASE_MAP = [
  { phrase: 'highly trusted', filter: { trustState: 'highly_trusted' } },
  { phrase: 'not verified', filter: { trustStates: ['unverified', 'suspicious'] } },
  { phrase: 'unverified', filter: { trustState: 'unverified' } },
  { phrase: 'suspicious', filter: { trustState: 'suspicious' } },
  { phrase: 'verified', filter: { trustState: 'verified' } },
  { phrase: 'in progress', filter: { status: 'in_progress' } },
  { phrase: 'unassigned', filter: { unassigned: true } },
  { phrase: 'escalated', filter: { escalated: true } },
  { phrase: 'open', filter: { statuses: [...OPEN_STATUSES] } },
  { phrase: 'sos', filter: { type: 'sos' } },
];

function parseEocQuery(rawText = '') {
  let working = String(rawText).toLowerCase();
  const filters = {};

  for (const entry of PHRASE_MAP) {
    const escaped = entry.phrase.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    const re = new RegExp(`\\b${escaped}\\b`, 'g');
    if (re.test(working)) {
      Object.assign(filters, entry.filter);
      working = working.replace(re, ' ');
    }
  }

  const tokens = working.replace(/[^a-z0-9\s]/g, ' ').split(/\s+/).filter(Boolean);
  for (const tok of tokens) {
    if (CATEGORIES.includes(tok) && !filters.category) filters.category = tok;
    if (LEVELS.includes(tok) && !filters.severity) filters.severity = tok;
    if (STATUSES.includes(tok) && !filters.status) filters.status = tok;
  }

  return filters;
}

module.exports = { parseEocQuery };
