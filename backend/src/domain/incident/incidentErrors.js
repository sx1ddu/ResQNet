const { DomainError } = require('../../shared/errors');

class IncidentDomainError extends DomainError {}

module.exports = { IncidentDomainError, DomainError };
