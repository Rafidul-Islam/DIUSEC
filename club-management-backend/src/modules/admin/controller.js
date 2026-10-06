'use strict';

const asyncHandler = require('../../utils/asyncHandler');
const { success, paginated } = require('../../utils/ApiResponse');
const adminService = require('./service');
const registrations = require('../registrations/service');
const members = require('../members/service');
const events = require('../events/service');
const payments = require('../payments/service');
const audit = require('../audit/service');
const db = require('../../config/db');

const stats = asyncHandler(async (_req, res) => {
  const data = await adminService.dashboardStats();
  return success(res, data);
});

// Registrations (delegates to the existing registration service —
// approval ID generation lives there, never duplicated in the dashboard).
const listRegistrations = asyncHandler(async (req, res) => {
  const { status, search, page, limit } = req.query;
  const result = await registrations.adminList({ status, search, page, limit });
  return paginated(res, result.rows, result);
});
const getRegistration = asyncHandler(async (req, res) => {
  const row = await registrations.adminGet(req.params.id);
  return success(res, { registration: row });
});
const approveRegistration = asyncHandler(async (req, res) => {
  const result = await registrations.approve(req.params.id, req.user.id, req.body.note);
  return success(res, result);
});
const rejectRegistration = asyncHandler(async (req, res) => {
  const result = await registrations.reject(req.params.id, req.user.id, req.body.note);
  return success(res, result);
});

// Members
const listMembers = asyncHandler(async (req, res) => {
  const { status, search, page, limit } = req.query;
  const result = await members.adminList({ status, search, page, limit });
  return paginated(res, result.rows, result);
});
const getMember = asyncHandler(async (req, res) => {
  const row = await members.adminGet(req.params.id);
  return success(res, { member: row });
});
const updateMember = asyncHandler(async (req, res) => {
  const member = await members.adminUpdate(req.params.id, req.body, req.user.id, {
    isSuperAdmin: req.user.role === 'SUPER_ADMIN',
  });
  return success(res, { member });
});
const deleteMember = asyncHandler(async (req, res) => {
  const deleted = await members.adminDelete(req.params.id, req.user.id);
  return success(res, { deleted });
});
const updateMemberStatus = asyncHandler(async (req, res) => {
  const member = await members.adminUpdateStatus(req.params.id, req.body.status, req.user.id);
  return success(res, { member });
});

// Events (admin side)
const listEvents = asyncHandler(async (req, res) => {
  const { status, search, page, limit } = req.query;
  const result = await events.adminList({ status, page, limit, search });
  return paginated(res, result.rows, result);
});
const createEvent = asyncHandler(async (req, res) => {
  // req.body is already validated by validate(eventCreateSchema) in routes
  // (422 envelope on failure) — no .parse here so Zod can never become a 500.
  const parsed = req.body;
  const event = await events.adminCreate(
    {
      title: parsed.title,
      description: parsed.description,
      bannerUrl: parsed.bannerUrl,
      eventDate: parsed.eventDate,
      startTime: parsed.startTime,
      endTime: parsed.endTime,
      location: parsed.location,
      registrationInfo: parsed.registrationInfo,
      status: parsed.status,
    },
    req.user.id
  );
  return success(res, { event }, 201);
});
const updateEvent = asyncHandler(async (req, res) => {
  const parsed = req.body;
  const event = await events.adminUpdate(req.params.id, parsed, req.user.id);
  return success(res, { event });
});
const deleteEvent = asyncHandler(async (req, res) => {
  const event = await events.adminRemove(req.params.id, req.user.id);
  return success(res, { event });
});

// Email retry + audit
const retryEmail = asyncHandler(async (req, res) => {
  const result = await adminService.retryEmail(req.params.id);
  return success(res, result);
});
// Payments (delegates to the existing payments service — no dashboard copies).
const listPayments = asyncHandler(async (req, res) => {
  const { status, page, limit } = req.query;
  const result = await payments.adminList({ status, page, limit });
  return paginated(res, result.rows, result);
});
const verifyPayment = asyncHandler(async (req, res) => {
  const result = await payments.verifyTrxId(req.body.trxId);
  return success(res, { verification: result });
});
const listEmails = asyncHandler(async (req, res) => {
  // req.query validated by validate(emailLogQuery): page/limit are safe ints.
  const { page, limit, status } = req.query;
  const offset = (page - 1) * limit;
  const params = [];
  let where = '';
  if (status) {
    params.push(status);
    where = `WHERE status = $${params.length}`;
  }
  params.push(limit, offset);
  const rows = await db.query(
    `SELECT * FROM email_logs ${where} ORDER BY created_at DESC LIMIT $${params.length - 1} OFFSET $${params.length}`,
    params
  );
  const total = await db.query(`SELECT COUNT(*)::int AS total FROM email_logs ${where}`, params.slice(0, status ? 1 : 0));
  return paginated(res, rows.rows, { page, limit, total: total.rows[0].total });
});
const listAudit = asyncHandler(async (req, res) => {
  const page = req.query.page || 1;
  const limit = req.query.limit || 50;
  const offset = (page - 1) * limit;
  const result = await audit.list(db, { entity: req.query.entity, limit, offset });
  return paginated(res, result.rows, { page, limit, total: result.total });
});

module.exports = {
  stats,
  listRegistrations,
  getRegistration,
  approveRegistration,
  rejectRegistration,
  listMembers,
  getMember,
  updateMember,
  deleteMember,
  updateMemberStatus,
  listEvents,
  createEvent,
  updateEvent,
  deleteEvent,
  retryEmail,
  listEmails,
  listPayments,
  verifyPayment,
  listAudit,
};
