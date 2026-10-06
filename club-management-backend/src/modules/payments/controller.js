'use strict';

const env = require('../../config/env');
const asyncHandler = require('../../utils/asyncHandler');
const { success, paginated } = require('../../utils/ApiResponse');
const service = require('./service');

const initiate = asyncHandler(async (req, res) => {
  const payment = await service.initiate(req.body.registrationId);
  return success(res, { payment }, 201);
});

// bKash redirects here after the user authorizes/cancels.
// We settle server-side, then 302 to the frontend result page.
const callback = asyncHandler(async (req, res) => {
  const { paymentID, status } = req.query;
  let outcome;
  try {
    outcome = await service.handleCallback({ paymentID, status });
  } catch (err) {
    const base = `${env.frontendUrl[0]}/payment/result`;
    return res.redirect(302, `${base}?status=error`);
  }
  const p = outcome.payment || {};
  const base = `${env.frontendUrl[0]}/payment/result`;
  const qs = new URLSearchParams({
    status: String(p.status || 'FAILED').toLowerCase(),
    invoice: p.merchantInvoiceNo || '',
    ...(p.trxId ? { trxId: p.trxId } : {}),
    ...(outcome.approved ? { approved: '1' } : {}),
    ...(outcome.member?.membership_id ? { memberId: outcome.member.membership_id } : {}),
  });
  return res.redirect(302, `${base}?${qs.toString()}`);
});

const getStatus = asyncHandler(async (req, res) => {
  const payment = await service.getStatus(req.params.id);
  return success(res, { payment });
});

const config = asyncHandler(async (_req, res) => {
  return success(res, { provider: 'bkash', feeBdt: service.fee(), currency: 'BDT' });
});

module.exports = { initiate, callback, getStatus, config };
