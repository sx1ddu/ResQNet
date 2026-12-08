class DomainError extends Error {
  constructor(code, message, { kind = 'conflict', details = undefined } = {}) {
    super(message);
    this.name = 'DomainError';
    this.code = code;
    this.kind = kind;
    this.details = details;
  }
}

module.exports = { DomainError };
