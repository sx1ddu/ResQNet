import { describe, it, expect } from 'vitest';
const { createRuleClassifier } = require('../../src/adapters/ai/ruleClassifier');
const { normaliseClassification, minimiseForExternalAi } = require('../../src/adapters/ai/normalise');
const { parseEocQuery } = require('../../src/domain/assistant/queryParser');
const { adviceFor } = require('../../src/domain/assistant/citizenAdvice');

const CORPUS = [
  { title: 'Firework display near park', description: 'Loud firework sounds reported during festival celebration, no injuries.', expectedCat: 'other', maxSev: 'low' },
  { title: 'Waterproof tent needed', description: 'Requesting waterproof tarp supplies for community hall.', expectedCat: 'other', maxSev: 'medium' },
  { title: 'Major earthquake tremor felt', description: 'Strong earthquake shaking high rise apartments in Thane West.', expectedCat: 'earthquake', minSev: 'high' },
  { title: 'Flash flood submerged street', description: 'Rising floodwater submerged cars and 15 people stranded on roofs.', expectedCat: 'flood', minSev: 'critical' },
  { title: 'Building collapsed on lane', description: 'Three storey building collapsed and residents trapped under rubble.', expectedCat: 'structural', minSev: 'critical' },
  { title: 'Factory fire spreading fast', description: 'Heavy flames and thick smoke spreading across warehouse block.', expectedCat: 'fire', minSev: 'critical' },
  { title: 'Cardiac patient not breathing', description: 'Elderly person collapsed with chest pain and not breathing, ambulance needed.', expectedCat: 'medical', minSev: 'critical' },
  { title: 'No fire or smoke observed', description: 'Caller checked basement; there is no fire and no smoke, minor false alarm.', expectedCat: 'other', maxSev: 'low' },
  { title: 'Gas leak in kitchen block', description: 'Strong smell of gas leak in residential lane, smoke detector active.', expectedCat: 'fire', minSev: 'high' },
  { title: 'Heavy bleeding after accident', description: 'Two riders injured with heavy bleeding near junction.', expectedCat: 'medical', minSev: 'critical' },
];

const SEV_RANK = { low: 1, medium: 2, high: 3, critical: 4 };

describe('AI Classifiers & Assistant Parser (UT-AI-*, UT-CHAT-*)', () => {
  const classifier = createRuleClassifier();

  it('UT-AI-01..05: rule classifier v2 uses word boundaries, negation, and supports earthquake', async () => {
    for (const row of CORPUS) {
      const out = await classifier.classify({ title: row.title, description: row.description });
      expect(out.category).toBe(row.expectedCat);
      if (row.minSev) expect(SEV_RANK[out.severity]).toBeGreaterThanOrEqual(SEV_RANK[row.minSev]);
      if (row.maxSev) expect(SEV_RANK[out.severity]).toBeLessThanOrEqual(SEV_RANK[row.maxSev]);
      expect(out.confidence).toBeLessThanOrEqual(90);
    }
  });

  it('UT-AI-06: normaliseClassification rejects invalid schema and strips control characters', () => {
    expect(() => normaliseClassification({ suggestedCategory: 'invalid', suggestedSeverity: 'high', confidence: 80, summary: 'ok' })).toThrow();
    expect(() => normaliseClassification({ suggestedCategory: 'flood', suggestedSeverity: 'high', confidence: 'NaN', summary: 'ok' })).toThrow();
    const ok = normaliseClassification({
      suggestedCategory: 'flood',
      suggestedSeverity: 'high',
      confidence: 140,
      summary: 'Flooding\u0007 detected\nnear station',
    });
    expect(ok.confidence).toBe(100);
    expect(ok.summary).toBe('Flooding detected near station');
  });

  it('UT-AI-07: minimiseForExternalAi redacts phones, emails, and flat numbers', () => {
    const min = minimiseForExternalAi({
      type: 'sos',
      title: 'Call +91 98200 12345 at Flat 4B',
      description: 'Email test.user@example.com for apartment 12A rescue',
    });
    expect(min.title).not.toContain('98200');
    expect(min.title).not.toContain('4B');
    expect(min.description).not.toContain('test.user@example.com');
    expect(min.description).not.toContain('12A');
  });

  it('UT-CHAT-01..04: queryParser distinguishes "highly trusted" from "high" severity and handles "not verified"', () => {
    expect(parseEocQuery('show highly trusted flood incidents')).toEqual({
      trustState: 'highly_trusted',
      category: 'flood',
    });
    expect(parseEocQuery('not verified sos unassigned')).toEqual({
      trustStates: ['unverified', 'suspicious'],
      type: 'sos',
      unassigned: true,
    });
    expect(adviceFor('There is an earthquake tremor').category).toBe('earthquake');
  });

  it('UT-AI-08: 80-example corpus achieves >=80% category accuracy and >=85% high/critical recall', async () => {
    const corpus = require('../fixtures/classification-corpus.json');
    expect(corpus.length).toBe(80);
    let correctCat = 0;
    let hcTotal = 0;
    let hcRecalled = 0;
    for (const row of corpus) {
      const out = await classifier.classify({ title: row.title, description: row.description });
      if (out.category === row.expectedCat) correctCat += 1;
      if (row.expectedMinSev === 'high' || row.expectedMinSev === 'critical') {
        hcTotal += 1;
        if (SEV_RANK[out.severity] >= SEV_RANK.high) hcRecalled += 1;
      }
    }
    expect(correctCat / corpus.length).toBeGreaterThanOrEqual(0.8);
    expect(hcRecalled / hcTotal).toBeGreaterThanOrEqual(0.85);
  });
});
