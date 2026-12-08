const { DomainError } = require('../../shared/errors');
const { FACILITY_STAFF, AUTHORITY } = require('../identity/roles');

function expectedFacilityTypeForRole(role) {
  if (role === 'hospital') return 'hospital';
  if (role === 'shelter') return 'shelter';
  return null;
}

function assertFacilityCreateAllowed(actor, { type, managedByUser }) {
  if (FACILITY_STAFF.includes(actor.role)) {
    const expectedType = expectedFacilityTypeForRole(actor.role);
    if (type !== expectedType) {
      throw new DomainError('FORBIDDEN_ACTION', `A ${actor.role} account can only register a ${expectedType}`, { kind: 'forbidden' });
    }
    return;
  }
  if (AUTHORITY.includes(actor.role) && managedByUser) {
    if (!FACILITY_STAFF.includes(managedByUser.role) || managedByUser.verification?.status !== 'approved') {
      throw new DomainError('VALIDATION_FAILED', 'managedBy user must be an approved hospital or shelter account', { kind: 'validation' });
    }
    if (expectedFacilityTypeForRole(managedByUser.role) !== type) {
      throw new DomainError('VALIDATION_FAILED', 'managedBy user role does not match facility type', { kind: 'validation' });
    }
  }
}

module.exports = { expectedFacilityTypeForRole, assertFacilityCreateAllowed };
