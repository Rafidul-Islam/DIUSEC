'use strict';

const asyncHandler = require('../../utils/asyncHandler');
const { success } = require('../../utils/ApiResponse');
const service = require('./service');

const adminLogin = asyncHandler(async (req, res) => {
  const result = await service.adminLogin(req.body);
  return success(res, result);
});

const memberLogin = asyncHandler(async (req, res) => {
  const result = await service.memberLogin(req.body);
  return success(res, result);
});

const memberSetPassword = asyncHandler(async (req, res) => {
  const member = await service.memberSetPassword(req.body);
  return success(res, { member }, 201);
});

const memberChangePassword = asyncHandler(async (req, res) => {
  const result = await service.memberChangePassword(req.user.id, req.body);
  return success(res, result);
});

const adminRefresh = asyncHandler(async (req, res) => {
  const result = service.refresh('admin', req.body.refreshToken);
  return success(res, result);
});

const memberRefresh = asyncHandler(async (req, res) => {
  const result = service.refresh('member', req.body.refreshToken);
  return success(res, result);
});

const meAdmin = asyncHandler(async (req, res) => {
  const db = require('../../config/db');
  const r = await db.query('SELECT id, name, email, role, status, last_login_at, created_at FROM admins WHERE id=$1', [req.user.id]);
  return success(res, { admin: r.rows[0] || null });
});

module.exports = { adminLogin, memberLogin, memberSetPassword, memberChangePassword, adminRefresh, memberRefresh, meAdmin };
