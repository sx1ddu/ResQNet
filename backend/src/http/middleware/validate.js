const { ValidationError } = require('../../shared/errors');

function validate(schemas = {}) {
  return (req, _res, next) => {
    req.valid = req.valid || {};
    const parts = ['params', 'query', 'body', 'headers'];
    for (const part of parts) {
      if (!schemas[part]) continue;
      const result = schemas[part].safeParse(req[part]);
      if (!result.success) {
        const fields = result.error.issues.map((issue) => ({
          path: [part, ...issue.path].join('.'),
          message: issue.message,
          code: issue.code,
        }));
        return next(new ValidationError('VALIDATION_FAILED', 'Request validation failed', { details: { fields } }));
      }
      req.valid[part] = result.data;
    }
    return next();
  };
}

module.exports = { validate };
