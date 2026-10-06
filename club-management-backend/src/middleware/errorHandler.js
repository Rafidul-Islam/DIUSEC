'use strict';

const ApiError = require('../utils/ApiError');

// eslint-disable-next-line no-unused-vars
function errorHandler(err, _req, res, _next) {
  // Malformed UUIDs in :id params surface as pg 22P02 — treat as 404 so
  // /api/events/bad-id etc. never become 500s (consistent envelope).
  if (!err.statusCode && err.code === '22P02') {
    return res.status(404).json({
      success: false,
      error: { code: 'NOT_FOUND', message: 'Not found' },
    });
  }
  const status = err.statusCode || 500;
  // Never leak driver codes (e.g. pg "28000") or raw details on 500s.
  const code = status >= 500 ? 'INTERNAL_ERROR' : err.code || 'ERROR';
  if (status >= 500) {
    // eslint-disable-next-line no-console
    console.error('[error]', err);
  }
  return res.status(status).json({
    success: false,
    error: {
      code,
      message: status >= 500 ? 'Something went wrong' : err.message,
      ...(err.details ? { details: err.details } : {}),
    },
  });
}

function notFound(_req, res) {
  return res.status(404).json({
    success: false,
    error: { code: 'NOT_FOUND', message: 'Route not found' },
  });
}

module.exports = { errorHandler, notFound };
