const { createRuleClassifier } = require('./ruleClassifier');
const { createGeminiClassifier } = require('./geminiClassifier');

function createClassifier(config = {}, deps = {}) {
  const rules = createRuleClassifier();
  const gemini =
    config.AI_PROVIDER === 'gemini' && config.GEMINI_API_KEY && config.GEMINI_MODEL
      ? createGeminiClassifier(config, deps)
      : null;

  return {
    provider: gemini ? 'gemini' : 'rules',
    rules,
    gemini,
    isAiEnabled: Boolean(gemini),
    classifyLocal(input) {
      return rules.classify(input);
    },
  };
}

module.exports = { createClassifier };
