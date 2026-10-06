'use strict';

const asyncHandler = require('../../utils/asyncHandler');
const { success, paginated } = require('../../utils/ApiResponse');
const service = require('./service');

const publicList = asyncHandler(async (req, res) => {
  const { search, page, limit, upcoming, past, from, to } = req.query;
  const result = await service.publicList({ search, page, limit, upcoming, past, from, to });
  return paginated(res, result.rows, result);
});

const publicGet = asyncHandler(async (req, res) => {
  const event = await service.publicGet(req.params.id);
  return success(res, { event });
});

module.exports = { publicList, publicGet };
