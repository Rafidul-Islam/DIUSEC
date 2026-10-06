'use strict';

const asyncHandler = require('../../utils/asyncHandler');
const { success } = require('../../utils/ApiResponse');
const service = require('./service');

const me = asyncHandler(async (req, res) => {
  const member = await service.me(req.user.id);
  return success(res, { member });
});

const updateMe = asyncHandler(async (req, res) => {
  const member = await service.updateMe(req.user.id, req.body);
  return success(res, { member });
});

module.exports = { me, updateMe };
