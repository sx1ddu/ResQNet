const rulesData = require('./ruleClassifier.rules.json');
const { normaliseClassification } = require('./normalise');

const NEGATION_WORDS = new Set(['no', 'not', 'without', 'never', 'none']);
const POSITIVE_BIGRAM_NEGATIONS = new Set(['not breathing']);

const CATEGORY_LABELS = {
  flood: 'Flood',
  fire: 'Fire',
  earthquake: 'Earthquake',
  structural: 'Structural collapse',
  medical: 'Medical emergency',
  other: 'Unclassified incident',
};

const ACTION_BY_SEVERITY = {
  critical: 'Immediate evacuation recommended.',
  high: 'Urgent response recommended.',
  medium: 'Monitor situation closely.',
  low: 'No immediate action required, continue monitoring.',
};

function tokenizeText(raw = '') {
  const normalized = String(raw || '')
    .normalize('NFKD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase();
  const tokens = normalized.split(/[^a-z0-9]+/).filter(Boolean);
  const bigrams = [];
  for (let i = 0; i < tokens.length - 1; i += 1) {
    bigrams.push({
      phrase: `${tokens[i]} ${tokens[i + 1]}`,
      negated: i > 0 && NEGATION_WORDS.has(tokens[i - 1]),
    });
  }
  return { tokens, bigrams };
}

function extractAffectedCount(text) {
  const match = String(text || '').match(
    /\b(\d{1,5})\s*(?:people|persons|residents|families|stranded|trapped|injured)\b/i
  );
  return match ? Number(match[1]) : null;
}

function createRuleClassifier() {
  return {
    name: 'rules',
    async classify({ title = '', description = '', type = 'incident_report' } = {}) {
      const fullText = `${title} ${description}`.trim();
      const { tokens, bigrams } = tokenizeText(fullText);

      const scores = {};
      const matchedKeywords = new Set();

      const isNegatedAt = (idx) => {
        if (idx > 0 && NEGATION_WORDS.has(tokens[idx - 1])) return true;
        if (idx > 2 && ['or', 'nor', 'and'].includes(tokens[idx - 1]) && NEGATION_WORDS.has(tokens[idx - 3])) {
          return true;
        }
        return false;
      };

      for (const [cat, spec] of Object.entries(rulesData.categories)) {
        let score = 0;

        // Score unigrams unless preceded by negation
        for (let i = 0; i < tokens.length; i += 1) {
          const tok = tokens[i];
          if (isNegatedAt(i)) continue;
          if (spec.keywords[tok]) {
            score += spec.keywords[tok];
            matchedKeywords.add(tok);
          }
        }

        // Score bigrams
        for (const bg of bigrams) {
          if (bg.negated && !POSITIVE_BIGRAM_NEGATIONS.has(bg.phrase)) continue;
          if (spec.bigrams[bg.phrase]) {
            score += spec.bigrams[bg.phrase];
            matchedKeywords.add(bg.phrase);
          }
        }

        scores[cat] = score;
      }

      let bestCategory = 'other';
      let bestScore = 0;
      for (const cat of rulesData.priority) {
        if (cat === 'other') continue;
        if ((scores[cat] || 0) > bestScore) {
          bestScore = scores[cat];
          bestCategory = cat;
        }
      }

      // Severity evaluation on active (non-negated) tokens and bigrams
      const activeTokens = new Set();
      for (let i = 0; i < tokens.length; i += 1) {
        if (!isNegatedAt(i)) activeTokens.add(tokens[i]);
      }
      const activeBigrams = new Set();
      for (const bg of bigrams) {
        if (!bg.negated || POSITIVE_BIGRAM_NEGATIONS.has(bg.phrase)) {
          activeBigrams.add(bg.phrase);
        }
      }

      const matchesPhrase = (phrase) =>
        phrase.includes(' ') ? activeBigrams.has(phrase) : activeTokens.has(phrase);

      let severity = 'medium';
      const affectedPeople = extractAffectedCount(fullText);

      if (rulesData.severity.criticalPhrases.some(matchesPhrase)) {
        severity = 'critical';
      } else if (
        rulesData.severity.highPhrases.some(matchesPhrase) ||
        (affectedPeople && affectedPeople >= 10)
      ) {
        severity = 'high';
      } else if (
        rulesData.severity.lowPhrases.some((p) => {
          if (p === 'no injuries') return bigrams.some((b) => b.phrase === 'no injuries');
          return matchesPhrase(p);
        })
      ) {
        severity = 'low';
      }

      if (type === 'sos' && (severity === 'low' || severity === 'medium')) {
        severity = 'high';
      }

      const confidence = Math.min(
        90,
        35 + Math.min(45, 15 * matchedKeywords.size) + (tokens.length >= 20 ? 10 : 0)
      );

      const label = CATEGORY_LABELS[bestCategory] || CATEGORY_LABELS.other;
      const parts = [`${label} reported.`];
      if (affectedPeople) parts.push(`Approximately ${affectedPeople} people affected.`);
      parts.push(ACTION_BY_SEVERITY[severity]);

      return normaliseClassification(
        {
          suggestedCategory: bestCategory,
          suggestedSeverity: severity,
          confidence,
          summary: parts.join(' '),
          extracted: { affectedPeople },
        },
        { source: 'rules', model: `rules-v${rulesData.rulesVersion}` }
      );
    },
  };
}

module.exports = { createRuleClassifier, tokenizeText, extractAffectedCount };
