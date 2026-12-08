const { DomainError } = require('../../shared/errors');

function deriveStatus({ capacityUsed, capacityTotal, statusMode = 'auto' }) {
  if (statusMode === 'manual_closed') return 'closed';
  return capacityUsed >= capacityTotal ? 'full' : 'operational';
}

function validateOccupancy({ capacityUsed, capacityTotal }) {
  if (!Number.isInteger(capacityTotal) || capacityTotal < 1 || capacityTotal > 100000) {
    throw new DomainError('VALIDATION_FAILED', 'capacityTotal must be an integer between 1 and 100000', { kind: 'validation' });
  }
  if (!Number.isInteger(capacityUsed) || capacityUsed < 0) {
    throw new DomainError('VALIDATION_FAILED', 'capacityUsed must be a non-negative integer', { kind: 'validation' });
  }
  if (capacityUsed > capacityTotal) {
    throw new DomainError('CAPACITY_EXCEEDED', 'capacityUsed cannot exceed capacityTotal', {
      kind: 'conflict',
      details: { capacityTotal },
    });
  }
}

module.exports = { deriveStatus, validateOccupancy };
