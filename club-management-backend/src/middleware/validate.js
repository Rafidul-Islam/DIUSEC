'use strict';

const ApiError = require('../utils/ApiError');

// validate(schema, source='body'): zod schema -> req[source]; strips unknown keys.
function validate(schema, source = 'body') {
  return (req, _res, next) => {
    const result = schema.safeParse(req[source]);
    if (!result.success) {
      const details = result.error.issues.map((i) => ({
        path: i.path.join('.'),
        message: i.message,
      }));
      return next(ApiError.unprocessable('Validation failed', details));
    }
    req[source] = result.data;
    return next();
  };
}

module.exports = validate;
