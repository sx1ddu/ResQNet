const { isOrgRole, isAuthority } = require('./roles');
const { DomainError } = require('../../shared/errors');

function canSubmit(actor) {
  if (!actor || actor.anonymous || !isOrgRole(actor.role)) return false;
  return ['not_submitted', 'rejected'].includes(actor.verification);
}

function canDecide(actor, targetUser) {
  if (!isAuthority(actor)) return false;
  if (!targetUser || !isOrgRole(targetUser.role)) return false;
  return targetUser.verification?.status === 'pending';
}

function assertCanDecide(actor, targetUser, { decision, note } = {}) {
  if (!isAuthority(actor)) {
    throw new DomainError('FORBIDDEN_ACTION', 'Only EOC or admin can decide verification', { kind: 'forbidden' });
  }
  if (!targetUser || !isOrgRole(targetUser.role)) {
    throw new DomainError('USER_NOT_FOUND', 'Verification submission not found', { kind: 'not_found' });
  }
  if (targetUser.verification?.status !== 'pending') {
    throw new DomainError('NOT_PENDING', 'Verification submission is not pending review', { kind: 'conflict' });
  }
  if (!['approved', 'rejected'].includes(decision)) {
    throw new DomainError('VALIDATION_FAILED', 'Decision must be approved or rejected', { kind: 'validation' });
  }
  if (decision === 'rejected' && (!note || String(note).trim().length < 5)) {
    throw new DomainError('REASON_REQUIRED', 'A rejection note of at least 5 characters is required', { kind: 'validation' });
  }
}

module.exports = { canSubmit, canDecide, assertCanDecide };
