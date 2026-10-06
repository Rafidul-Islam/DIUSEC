'use strict';

const ApiError = require('../utils/ApiError');

// Usage: requireRole('SUPER_ADMIN'), requireRole('ADMIN','MODERATOR'), requireRole('MEMBER')
function requireRole(...allowed) {
  return (req, _res, next) => {
    if (!req.user) return next(ApiError.unauthorized());
    if (!allowed.includes(req.user.role)) return next(ApiError.forbidden('Insufficient role'));
    return next();
  };
}

module.exports = requireRole;
