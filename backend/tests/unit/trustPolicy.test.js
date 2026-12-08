import { describe, it, expect } from 'vitest';
const { WEIGHTS } = require('../../src/domain/incident/trustConfig');
const { wilsonLowerBound, computeTrust } = require('../../src/domain/incident/trustPolicy');

describe('Trust Model v2 (UT-TRU-01, UT-TRU-10..21)', () => {
  it('weights sum to 1.0', () => {
    const sum = Object.values(WEIGHTS).reduce((a, b) => a + b, 0);
    expect(sum).toBeCloseTo(1.0, 10);
  });

  it('UT-TRU-01: Wilson lower bound matches reference table values', () => {
    expect(wilsonLowerBound(0, 0)).toBe(0);
    expect(wilsonLowerBound(1, 1)).toBeCloseTo(0.207, 3);
    expect(wilsonLowerBound(2, 2)).toBeCloseTo(0.342, 3);
    expect(wilsonLowerBound(3, 3)).toBeCloseTo(0.438, 3);
    expect(wilsonLowerBound(4, 4)).toBeCloseTo(0.510, 3);
    expect(wilsonLowerBound(5, 5)).toBeCloseTo(0.566, 3);
    expect(wilsonLowerBound(10, 10)).toBeCloseTo(0.722, 3);
    expect(wilsonLowerBound(3, 4)).toBeCloseTo(0.301, 3);
    expect(wilsonLowerBound(4, 5)).toBeCloseTo(0.376, 3);
    expect(wilsonLowerBound(8, 10)).toBeCloseTo(0.490, 3);
    expect(wilsonLowerBound(2, 4)).toBeCloseTo(0.150, 3);
    expect(wilsonLowerBound(5, 10)).toBeCloseTo(0.237, 3);
  });

  it('UT-TRU-10 (S1): Spoofed coordinates = incident, keyword-stuffed text, new account, no votes stays unverified', () => {
    const res = computeTrust({
      state: {
        location: { coordinates: [72.85, 19.04] },
        reporterLocation: { coordinates: [72.85, 19.04] },
        crowdSummary: { confirmCount: 0, disputeCount: 0, confirmVoters: 0, disputeVoters: 0 },
        authorityVerification: { status: 'pending' },
        aiAnalysis: { confidence: 95 },
      },
      reporterReputation: 0.3,
    });
    expect(res.trustScore).toBe(55);
    expect(res.trustState).toBe('unverified');
  });

  it('UT-TRU-11 (S2): No reporter fix, keyword text, new account, 1 sock-puppet confirm stays unverified', () => {
    const res = computeTrust({
      state: {
        location: { coordinates: [72.85, 19.04] },
        reporterLocation: null,
        crowdSummary: { confirmCount: 1, disputeCount: 0, confirmVoters: 1, disputeVoters: 0 },
        authorityVerification: { status: 'pending' },
        aiAnalysis: { confidence: 90 },
      },
      reporterReputation: 0.3,
    });
    expect(res.trustScore).toBe(52);
    expect(res.trustState).toBe('unverified');
  });

  it('UT-TRU-12 (S3/S4/S5): Genuine report needs 4 unanimous confirms (LB >= 0.5) for verified via crowd', () => {
    const baseState = {
      location: { coordinates: [72.85, 19.04] },
      reporterLocation: { coordinates: [72.85, 19.04] },
      authorityVerification: { status: 'pending' },
      aiAnalysis: { confidence: 65 },
    };

    const s3 = computeTrust({
      state: { ...baseState, crowdSummary: { confirmCount: 0, disputeCount: 0, confirmVoters: 0, disputeVoters: 0 } },
      reporterReputation: 0.5,
    });
    expect(s3.trustScore).toBe(56);
    expect(s3.trustState).toBe('unverified');

    const s5 = computeTrust({
      state: { ...baseState, crowdSummary: { confirmCount: 3, disputeCount: 0, confirmVoters: 3, disputeVoters: 0 } },
      reporterReputation: 0.5,
    });
    expect(s5.trustScore).toBe(61);
    expect(s5.trustState).toBe('unverified');

    const s4 = computeTrust({
      state: { ...baseState, crowdSummary: { confirmCount: 4, disputeCount: 0, confirmVoters: 4, disputeVoters: 0 } },
      reporterReputation: 0.5,
    });
    expect(s4.trustScore).toBe(62);
    expect(s4.trustState).toBe('verified');
  });

  it('UT-TRU-13 (S7/S8/S9/S10/S12): Authority & dispute boundaries', () => {
    const s7 = computeTrust({
      state: {
        location: { coordinates: [72.85, 19.04] },
        reporterLocation: { coordinates: [72.85, 19.04] },
        crowdSummary: { confirmCount: 0, disputeCount: 10, confirmVoters: 0, disputeVoters: 10 },
        authorityVerification: { status: 'pending' },
        aiAnalysis: { confidence: 75 },
      },
      reporterReputation: 0.5,
    });
    expect(s7.trustState).toBe('suspicious');

    const s8 = computeTrust({
      state: {
        location: { coordinates: [72.85, 19.04] },
        reporterLocation: { coordinates: [72.85, 19.04] },
        crowdSummary: { confirmCount: 0, disputeCount: 0, confirmVoters: 0, disputeVoters: 0 },
        authorityVerification: { status: 'confirmed' },
        aiAnalysis: { confidence: 65 },
      },
      reporterReputation: 0.5,
    });
    expect(s8.trustScore).toBe(73);
    expect(s8.trustState).toBe('verified');

    const s9 = computeTrust({
      state: {
        location: { coordinates: [72.85, 19.04] },
        reporterLocation: { coordinates: [72.85, 19.04] },
        crowdSummary: { confirmCount: 4, disputeCount: 0, confirmVoters: 4, disputeVoters: 0 },
        authorityVerification: { status: 'confirmed' },
        aiAnalysis: { confidence: 85 },
      },
      reporterReputation: 0.8,
    });
    expect(s9.trustState).toBe('highly_trusted');

    const s10 = computeTrust({
      state: {
        location: { coordinates: [72.85, 19.04] },
        reporterLocation: { coordinates: [72.85, 19.04] },
        crowdSummary: { confirmCount: 0, disputeCount: 0, confirmVoters: 0, disputeVoters: 0 },
        authorityVerification: { status: 'rejected' },
        aiAnalysis: { confidence: 75 },
      },
      reporterReputation: 0.5,
    });
    expect(s10.trustState).toBe('suspicious');

    const s12 = computeTrust({
      state: {
        location: { coordinates: [72.85, 19.04] },
        reporterLocation: null,
        crowdSummary: { confirmCount: 0, disputeCount: 0, confirmVoters: 0, disputeVoters: 0 },
        authorityVerification: { status: 'pending' },
        aiAnalysis: { confidence: 50 },
      },
      reporterReputation: 0.5,
    });
    expect(s12.trustScore).toBe(50);
    expect(s12.trustState).toBe('unverified');
  });
});
