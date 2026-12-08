const { CATEGORIES, LEVELS } = require('../../domain/incident/incident.constants');
const { ExternalServiceError } = require('../../shared/errors');

function stripControlChars(str) {
  // eslint-disable-next-line no-control-regex
  return String(str || '').replace(/[\x00-\x1F\x7F]/g, ' ').replace(/\s+/g, ' ').trim();
}

function normaliseClassification(raw, { source = 'rules', model = null } = {}) {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) {
    throw new ExternalServiceError('AI_OUTPUT_INVALID', 'Classifier output must be an object');
  }

  const category = raw.suggestedCategory ?? raw.category;
  const severity = raw.suggestedSeverity ?? raw.severity;
  const confidenceNum = Number(raw.confidence);
  const summary = stripControlChars(raw.summary).slice(0, 500);

  if (!CATEGORIES.includes(category)) {
    throw new ExternalServiceError('AI_OUTPUT_INVALID', `Invalid category from classifier: ${category}`);
  }
  if (!LEVELS.includes(severity)) {
    throw new ExternalServiceError('AI_OUTPUT_INVALID', `Invalid severity from classifier: ${severity}`);
  }
  if (!Number.isFinite(confidenceNum)) {
    throw new ExternalServiceError('AI_OUTPUT_INVALID', 'Invalid confidence from classifier');
  }
  if (!summary) {
    throw new ExternalServiceError('AI_OUTPUT_INVALID', 'Classifier summary must be a non-empty string');
  }

  return {
    category,
    severity,
    suggestedCategory: category,
    suggestedSeverity: severity,
    confidence: Math.max(0, Math.min(100, Math.round(confidenceNum))),
    summary,
    source,
    model,
    extracted: raw.extracted || { affectedPeople: null },
  };
}

function minimiseForExternalAi(incident) {
  const cleanText = (str) =>
    String(str || '')
      .replace(/[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}/gi, '[EMAIL]')
      .replace(/\+?\d[\d\s\-()]{7,}\d/g, '[PHONE]')
      .replace(/\b(flat|house|room|apt|apartment|door)\s*(?:no\.?|#)?\s*[a-z0-9-]+\b/gi, '[ADDRESS_UNIT]')
      .slice(0, 2000);

  return {
    type: incident.type || 'incident_report',
    title: cleanText(incident.title),
    description: cleanText(incident.description),
  };
}

module.exports = { normaliseClassification, minimiseForExternalAi, stripControlChars };
