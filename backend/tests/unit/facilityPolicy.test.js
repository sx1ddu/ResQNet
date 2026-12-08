import { describe, it, expect } from 'vitest';
const { deriveStatus, validateOccupancy } = require('../../src/domain/facility/capacityPolicy');
const { assertFacilityCreateAllowed } = require('../../src/domain/facility/facilityRules');

describe('Facility Capacity Policy & Rules (UT-FAC-*)', () => {
  it('UT-FAC-01: deriveStatus enforces manual_closed and capacity-derived full', () => {
    expect(deriveStatus({ capacityUsed: 50, capacityTotal: 100, statusMode: 'auto' })).toBe('operational');
    expect(deriveStatus({ capacityUsed: 100, capacityTotal: 100, statusMode: 'auto' })).toBe('full');
    expect(deriveStatus({ capacityUsed: 10, capacityTotal: 100, statusMode: 'manual_closed' })).toBe('closed');
  });

  it('UT-FAC-02: validateOccupancy enforces integer bounds 0 <= used <= total', () => {
    expect(() => validateOccupancy({ capacityUsed: -1, capacityTotal: 10 })).toThrow();
    expect(() => validateOccupancy({ capacityUsed: 11, capacityTotal: 10 })).toThrow(/exceed/i);
    expect(() => validateOccupancy({ capacityUsed: 1.5, capacityTotal: 10 })).toThrow();
    expect(() => validateOccupancy({ capacityUsed: 0, capacityTotal: 0 })).toThrow();
    expect(() => validateOccupancy({ capacityUsed: 10, capacityTotal: 10 })).not.toThrow();
  });

  it('UT-FAC-03: hospital staff cannot create shelter and vice versa', () => {
    expect(() =>
      assertFacilityCreateAllowed({ role: 'hospital' }, { type: 'shelter' })
    ).toThrow(/hospital/i);
    expect(() =>
      assertFacilityCreateAllowed({ role: 'shelter' }, { type: 'shelter' })
    ).not.toThrow();
  });
});
