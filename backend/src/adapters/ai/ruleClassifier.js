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

// Words that may sit between a negation and the negated term ("not a medical emergency",
// "no sign of fire") without ending the negation.
const NEGATION_FILLERS = new Set(['a', 'an', 'the', 'any', 'sign', 'signs', 'of', 'real', 'actual', 'serious', 'really', 'such']);
const MAX_NEGATION_GAP = 3;

function tokenizeText(raw = '') {
  const normalized = String(raw || '')
    .normalize('NFKD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase();
  // Clause boundaries stop negation scope: "No fire, only smoke" negates fire, not smoke.
  const clauses = normalized.split(/[.,;:!?\n]+|\bbut\b|\bonly\b/);
  const tokens = [];
  const clauseOf = [];
  clauses.forEach((clause, ci) => {
    for (const t of clause.split(/[^a-z0-9]+/).filter(Boolean)) {
      tokens.push(t);
      clauseOf.push(ci);
    }
  });

  const negated = tokens.map((_, i) => {
    for (let back = 1; back <= MAX_NEGATION_GAP && i - back >= 0; back += 1) {
      const j = i - back;
      if (clauseOf[j] !== clauseOf[i]) return false;
      if (NEGATION_WORDS.has(tokens[j])) return true;
      // "no flooding and no fire" / "not fire or smoke": coordination keeps the earlier negation
      if (['or', 'nor', 'and'].includes(tokens[j])) continue;
      if (!NEGATION_FILLERS.has(tokens[j])) return false;
    }
    return false;
  });

  const bigrams = [];
  for (let i = 0; i < tokens.length - 1; i += 1) {
    if (clauseOf[i] !== clauseOf[i + 1]) continue;
    bigrams.push({
      phrase: `${tokens[i]} ${tokens[i + 1]}`,
      negated: negated[i],
    });
  }
  return { tokens, bigrams, negated };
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
      const { tokens, bigrams, negated } = tokenizeText(fullText);

      const scores = {};
      const negatedScores = {};
      const matchedKeywords = new Set();
      const isNegatedAt = (idx) => negated[idx];

      for (const [cat, spec] of Object.entries(rulesData.categories)) {
        let score = 0;
        let negScore = 0;

        // Score unigrams; a negated keyword counts as explicit denial evidence instead
        for (let i = 0; i < tokens.length; i += 1) {
          const tok = tokens[i];
          if (!spec.keywords[tok]) continue;
          if (isNegatedAt(i)) {
            negScore += spec.keywords[tok];
            continue;
          }
          score += spec.keywords[tok];
          matchedKeywords.add(tok);
        }

        // Score bigrams
        for (const bg of bigrams) {
          if (!spec.bigrams[bg.phrase]) continue;
          if (bg.negated && !POSITIVE_BIGRAM_NEGATIONS.has(bg.phrase)) {
            negScore += spec.bigrams[bg.phrase];
            continue;
          }
          score += spec.bigrams[bg.phrase];
          matchedKeywords.add(bg.phrase);
        }

        scores[cat] = score;
        negatedScores[cat] = negScore;
      }

      // Explicit denial ("no fire, only smoke from cooking") outweighs weaker indirect evidence
      // for the same category. Such categories are not chosen and their keywords do not raise severity.
      const deniedKeywords = new Set();
      for (const [cat, spec] of Object.entries(rulesData.categories)) {
        if (negatedScores[cat] > 0 && negatedScores[cat] >= scores[cat]) {
          scores[cat] = 0;
          for (const k of Object.keys(spec.keywords)) deniedKeywords.add(k);
          for (const b of Object.keys(spec.bigrams)) deniedKeywords.add(b);
        }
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

      // Severity evaluation on active (non-negated, non-denied) tokens and bigrams
      const activeTokens = new Set();
      for (let i = 0; i < tokens.length; i += 1) {
        if (!isNegatedAt(i) && !deniedKeywords.has(tokens[i])) activeTokens.add(tokens[i]);
      }
      const activeBigrams = new Set();
      for (const bg of bigrams) {
        if ((!bg.negated || POSITIVE_BIGRAM_NEGATIONS.has(bg.phrase)) && !deniedKeywords.has(bg.phrase)) {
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
