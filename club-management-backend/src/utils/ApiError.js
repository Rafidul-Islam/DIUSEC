'use strict';

class ApiError extends Error {
  constructor(statusCode, message, details, code) {
    super(message);
    this.statusCode = statusCode;
    this.details = details;
    this.code = code || 'ERROR';
  }

  static badRequest(msg = 'Bad request', details) {
    return new ApiError(400, msg, details, 'BAD_REQUEST');
  }
  static unauthorized(msg = 'Unauthorized') {
    return new ApiError(401, msg, undefined, 'UNAUTHORIZED');
  }
  static forbidden(msg = 'Forbidden') {
    return new ApiError(403, msg, undefined, 'FORBIDDEN');
  }
  static notFound(msg = 'Not found') {
    return new ApiError(404, msg, undefined, 'NOT_FOUND');
  }
  static conflict(msg = 'Conflict', details) {
    return new ApiError(409, msg, details, 'CONFLICT');
  }
  static unprocessable(msg = 'Validation failed', details) {
    return new ApiError(422, msg, details, 'VALIDATION_ERROR');
  }
  static tooMany(msg = 'Too many requests') {
    return new ApiError(429, msg, undefined, 'RATE_LIMITED');
  }
}

module.exports = ApiError;
