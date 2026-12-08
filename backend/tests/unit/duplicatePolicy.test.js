import { describe, it, expect } from 'vitest';
const {
  tokenize,
  jaccard,
  isCategoryCompatible,
  scoreCandidate,
} = require('../../src/domain/incident/duplicatePolicy');

describe('Duplicate Policy (UT-DUP-01..06)', () => {
  it('UT-DUP-01: prevents fire vs flood cross-category matching', () => {
    expect(isCategoryCompatible('fire', 'flood')).toBe(false);
    expect(isCategoryCompatible('flood', 'structural')).toBe(true);
    expect(isCategoryCompatible('medical', 'structural')).toBe(false);
    expect(isCategoryCompatible('other', 'medical')).toBe(true);

    const res = scoreCandidate(
      { category: 'fire', title: 'Emergency at MG Road', description: 'Heavy crisis near MG Road market', createdAt: new Date() },
      { category: 'flood', title: 'Emergency at MG Road', description: 'Heavy crisis near MG Road market', distanceMeters: 50, createdAt: new Date() }
    );
    expect(res.eligible).toBe(false);
  });

  it('UT-DUP-02: suggests near-identical flood reports within 500 m and 6 h', () => {
    const now = new Date();
    const res = scoreCandidate(
      {
        category: 'flood',
        title: 'Flooded street near Hindmata junction',
        description: 'Water rising rapidly near Hindmata junction residents stranded',
        createdAt: now,
      },
      {
        category: 'flood',
        title: 'Flooded street near Hindmata junction',
        description: 'Water rising rapidly near Hindmata junction residents trapped',
        distanceMeters: 100,
        createdAt: new Date(now.getTime() - 30 * 60000),
      }
    );
    expect(res.eligible).toBe(true);
    expect(res.suggest).toBe(true);
    expect(res.score).toBeGreaterThanOrEqual(0.55);
  });

  it('UT-DUP-03: does not suggest when text Jaccard is below 0.20 even if nearby and recent', () => {
    const now = new Date();
    const res = scoreCandidate(
      {
        category: 'flood',
        title: 'Overflowing culvert at north bridge',
        description: 'Drainage blocked near north bridge exit',
        createdAt: now,
      },
      {
        category: 'flood',
        title: 'Basement submerged at south apartment',
        description: 'Pump failure inside residential cellar',
        distanceMeters: 40,
        createdAt: new Date(now.getTime() - 5 * 60000),
      }
    );
    expect(res.eligible).toBe(true);
    expect(res.components.text).toBeLessThan(0.20);
    expect(res.suggest).toBe(false);
  });

  it('UT-DUP-04: normalises stop words and light stemming', () => {
    const t = tokenize('Please help! Flooding streets and trapped residents');
    expect(t.has('please')).toBe(false);
    expect(t.has('help')).toBe(false);
    expect(t.has('flood')).toBe(true);
    expect(jaccard(t, tokenize('Flood streets resident trapped'))).toBeGreaterThan(0.5);
  });
});
