const appErrors = require('./AppError');
const { DomainError } = require('./DomainError');

module.exports = {
  ...appErrors,
  DomainError,
};
