'use strict';

const asyncHandler = require('../../utils/asyncHandler');
const { success, paginated } = require('../../utils/ApiResponse');
const service = require('./service');

const create = asyncHandler(async (req, res) => {
  const idempotencyKey = req.headers['idempotency-key'] || req.headers['x-idempotency-key'] || null;
  const { registration, duplicate } = await service.create(req.body, idempotencyKey);
  // Clean public response: id + PENDING status only. No idempotency_key,
  // reviewed_by, stack traces, or other internal DB details.
  return success(
    res,
    {
      registration: service.toPublicDTO(registration),
      message: duplicate
        ? 'Registration already received'
        : 'Registration submitted — pending review. Confirmation email queued.',
    },
    duplicate ? 200 : 201
  );
});

const getStatus = asyncHandler(async (req, res) => {
  const result = await service.getStatus(req.params.id, req.query.email);
  return success(res, result);
});

module.exports = { create, getStatus };
