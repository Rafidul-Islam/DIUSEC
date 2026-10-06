'use strict';

const { verifyToken } = require('../utils/jwt');
const ApiError = require('../utils/ApiError');

function bearer(req) {
  const h = req.headers.authorization || '';
  const [scheme, token] = h.split(' ');
  if (scheme !== 'Bearer' || !token) return null;
  return token;
}

// audience: 'admin' | 'member'. Attaches req.user = { id, email, role, aud }.
function requireAuth(audience) {
  return (req, _res, next) => {
    const token = bearer(req);
    if (!token) return next(ApiError.unauthorized('Missing bearer token'));
    try {
      const decoded = verifyToken(token, audience);
      if (decoded.aud !== audience) return next(ApiError.forbidden('Wrong token audience'));
      if (decoded.type === 'refresh') return next(ApiError.unauthorized('Refresh token not valid here'));
      req.user = { id: decoded.sub, email: decoded.email, role: decoded.role, aud: decoded.aud };
      return next();
    } catch (err) {
      return next(ApiError.unauthorized('Invalid or expired token'));
    }
  };
}

const requireAdminAuth = requireAuth('admin');
const requireMemberAuth = requireAuth('member');

module.exports = { requireAuth, requireAdminAuth, requireMemberAuth };
