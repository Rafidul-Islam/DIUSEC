'use strict';

const db = require('../../config/db');
const env = require('../../config/env');
const ApiError = require('../../utils/ApiError');
const audit = require('../audit/service');
const bkash = require('./bkash');
const sslcommerz = require('./sslcommerz');
const registrations = require('../registrations/service');

function fee() {
  // Canonical "200.00" string — verification normalizes both sides to paisa.
  return Number(env.payments.feeBdt).toFixed(2);
}

function callbackURL() {
  return `${env.payments.publicApiUrl.replace(/\/$/, '')}/api/payments/bkash/callback`;
}

function invoiceNo(registrationId) {
  return `REG-${String(registrationId).replace(/-/g, '').slice(0, 8).toUpperCase()}-${Date.now()}`;
}

// Decimal-safe BDT comparison: both "200", "200.0" and "200.00" are 20000 paisa.
function toPaisa(value) {
  const raw = String(value ?? '').trim();
  if (!/^\d+(\.\d{1,2})?$/.test(raw)) return null;
  const [whole, fraction = ''] = raw.split('.');
  return Number(whole) * 100 + Number(`${fraction}00`.slice(0, 2));
}

function executeMatches(paymentID, row, d) {
  const paidPaisa = toPaisa(d.amount);
  return (
    d.transactionStatus === 'Completed' &&
    String(d.paymentID || '') === String(paymentID) &&
    paidPaisa !== null &&
    paidPaisa === toPaisa(row.amount) &&
    (d.currency || 'BDT') === 'BDT' &&
    d.merchantInvoiceNumber === row.merchant_invoice_no
  );
}

function publicPayment(row) {
  if (!row) return null;
  const gatewayUrl = row.gateway_url || (row.status === 'INITIATED' ? row.bkash_url : undefined);
  return {
    id: row.id,
    provider: row.provider || 'bkash',
    status: row.status,
    amount: row.amount,
    currency: row.currency,
    merchantInvoiceNo: row.merchant_invoice_no,
    trxId: row.trx_id || row.bank_tran_id || null,
    bkashUrl: row.status === 'INITIATED' ? row.bkash_url : undefined,
    gatewayUrl: row.status === 'INITIATED' ? gatewayUrl : undefined,
    createdAt: row.created_at,
  };
}

// POST /api/payments/bkash/create { registrationId }
// Amount comes from env, never the client. Reuses a fresh INITIATED row.
async function initiate(registrationId) {
  const reg = await db.query('SELECT id, email, status, payment_status FROM registrations WHERE id = $1', [
    registrationId,
  ]);
  if (reg.rowCount === 0) throw ApiError.notFound('Registration not found');
  if (reg.rows[0].payment_status === 'PAID') throw ApiError.conflict('This registration is already paid');
  if (reg.rows[0].status === 'REJECTED') {
    throw ApiError.conflict('This application was rejected — please submit a fresh application to pay.');
  }

  const existing = await db.query(
    `SELECT * FROM payments WHERE registration_id = $1 AND status = 'INITIATED'
     AND created_at > NOW() - INTERVAL '1 hour' ORDER BY created_at DESC LIMIT 1`,
    [registrationId]
  );
  if (existing.rowCount > 0) return publicPayment(existing.rows[0]);

  const amount = fee();
  const merchantInvoiceNumber = invoiceNo(registrationId);
  const payerReference = reg.rows[0].email;

  const created = await bkash.createPayment({
    amount,
    currency: 'BDT',
    merchantInvoiceNumber,
    payerReference,
    callbackURL: callbackURL(),
  });
  if (!created.ok || !created.data?.paymentID || !created.data?.bkashURL) {
    throw ApiError.badRequest(`bKash payment creation failed: ${created.error || 'unknown error'}`);
  }

  const r = await db.query(
    `INSERT INTO payments(registration_id, provider, amount, currency, merchant_invoice_no,
      payer_reference, bkash_payment_id, bkash_url, status)
     VALUES ($1,'bkash',$2,'BDT',$3,$4,$5,$6,'INITIATED') RETURNING *`,
    [registrationId, amount, merchantInvoiceNumber, payerReference, created.data.paymentID, created.data.bkashURL]
  );
  await audit.record(db, {
    actorType: 'system',
    action: 'payment.initiated',
    entity: 'payment',
    entityId: r.rows[0].id,
    meta: { registrationId, invoice: merchantInvoiceNumber },
  });
  return publicPayment(r.rows[0]);
}

// GET /api/payments/bkash/callback?paymentID=…&status=…
// Returns { payment } — the controller issues the 302.
async function handleCallback({ paymentID, status }) {
  if (!paymentID) throw ApiError.badRequest('Missing paymentID in callback');

  const found = await db.query('SELECT * FROM payments WHERE bkash_payment_id = $1', [paymentID]);
  if (found.rowCount === 0) throw ApiError.notFound('Unknown payment');
  const row = found.rows[0];
  if (row.status !== 'INITIATED') {
    return { payment: publicPayment(row) }; // already settled — idempotent replay
  }

  // Every write below is conditional on INITIATED so a delayed duplicate
  // callback can never overwrite COMPLETED or another terminal state.
  const settleFailure = async (next, raw) => {
    await db.query(
      `UPDATE payments SET status = $2, raw_callback = COALESCE($3, raw_callback)
       WHERE id = $1 AND status = 'INITIATED'`,
      [row.id, next, raw || null]
    );
    return { payment: await fresh(row.id) };
  };

  if (status !== 'success') {
    const next =
      status === 'cancel' || status === 'cancelled'
        ? 'CANCELLED'
        : status === 'failure' || status === 'failed'
          ? 'FAILED'
          : 'EXPIRED';
    return settleFailure(next);
  }

  // status=success only means the user authorized — VERIFY via execute.
  // The row context lets the mock client resume after a dev-server restart.
  const exec = await bkash.executePayment(paymentID, {
    amount: row.amount,
    currency: row.currency,
    merchantInvoiceNumber: row.merchant_invoice_no,
    payerReference: row.payer_reference,
  });
  const d = exec.data || {};

  // Transport/5xx failures are not proof of failure — leave INITIATED so a
  // retry (or future reconciliation) can settle the payment later.
  if (!exec.ok) {
    return { payment: publicPayment(row), error: exec.error || 'bKash execute failed' };
  }

  if (!executeMatches(paymentID, row, d)) {
    await db.query(
      `UPDATE payments SET status = 'FAILED', raw_callback = $2
       WHERE id = $1 AND status = 'INITIATED'`,
      [row.id, d && typeof d === 'object' ? d : {}]
    );
    return {
      payment: await fresh(row.id),
      error: `verification mismatch (status=${d.transactionStatus}, amount=${d.amount})`,
    };
  }

  const settled = await db.withTransaction(async (client) => {
    const upd = await client.query(
      `UPDATE payments SET status = 'COMPLETED', trx_id = $2, raw_callback = $3
       WHERE id = $1 AND status = 'INITIATED' RETURNING id`,
      [row.id, d.trxID, d]
    );
    if (upd.rowCount === 0) return false;
    await client.query(`UPDATE registrations SET payment_status = 'PAID' WHERE id = $1`, [row.registration_id]);
    await audit.record(client, {
      actorType: 'system',
      action: 'payment.completed',
      entity: 'payment',
      entityId: row.id,
      meta: { registrationId: row.registration_id, trxId: d.trxID, amount: String(row.amount) },
    });
    return true;
  });

  if (!settled) return { payment: await fresh(row.id) };

  // Policy: a verified payer is approved without waiting for a human.
  // PENDING → auto-approve (member + ID via the existing workflow);
  // APPROVED → just attach the membership ID for display;
  // REJECTED → paid but stays rejected for admin re-review.
  // Approval failure never un-completes the payment (money is verified).
  let approved = false;
  let member = null;
  try {
    const regNow = await db.query('SELECT status, member_id FROM registrations WHERE id = $1', [
      row.registration_id,
    ]);
    const st = regNow.rows[0]?.status;
    if (st === 'PENDING') {
      const out = await registrations.approve(
        row.registration_id,
        null,
        'Auto-approved on verified bKash payment'
      );
      approved = true;
      member = out.member;
    } else if (st === 'APPROVED' && regNow.rows[0]?.member_id) {
      const m = await db.query('SELECT membership_id FROM members WHERE id = $1', [
        regNow.rows[0].member_id,
      ]);
      if (m.rowCount > 0) {
        approved = true;
        member = m.rows[0];
      }
    }
  } catch (err) {
    // eslint-disable-next-line no-console
    console.error('[payments] auto-approve failed:', err.message);
  }
  return { payment: { ...(await fresh(row.id)), status: 'COMPLETED' }, approved, member };
}

async function fresh(id) {
  const r = await db.query('SELECT * FROM payments WHERE id = $1', [id]);
  return publicPayment(r.rows[0]);
}

async function getStatus(id) {
  const r = await db.query('SELECT * FROM payments WHERE id = $1', [id]);
  if (r.rowCount === 0) throw ApiError.notFound('Payment not found');
  return publicPayment(r.rows[0]);
}

async function adminList({ status, page = 1, limit = 20 }) {
  const offset = (page - 1) * limit;
  const params = [];
  let where = '';
  if (status) {
    params.push(status);
    where = `WHERE p.status = $${params.length}`;
  }
  params.push(limit, offset);
  const rows = await db.query(
    `SELECT p.*, r.email AS registration_email FROM payments p
     LEFT JOIN registrations r ON r.id = p.registration_id
     ${where} ORDER BY p.created_at DESC LIMIT $${params.length - 1} OFFSET $${params.length}`,
    params
  );
  const total = await db.query(
    `SELECT COUNT(*)::int AS total FROM payments ${status ? 'WHERE status = $1' : ''}`,
    status ? [status] : []
  );
  return { rows: rows.rows, total: total.rows[0].total, page, limit };
}

// Verifies a wallet trxID (e.g. a manually entered transaction ID) via bKash search.
async function verifyTrxId(trxID) {
  const clean = String(trxID || '').trim();
  if (!clean) throw ApiError.badRequest('trxID is required');
  const r = await bkash.searchTransaction(clean);
  if (!r.ok) throw ApiError.badRequest(`bKash lookup failed: ${r.error}`);
  return r.data;
}

// ---------------------------------------------------------------------------
// SSLCommerz (cards + bKash + Nagad + Rocket via one gateway).
// Same policy as bKash: amounts from env, verify server-side via the
// validation API with val_id, then COMPLETE + auto-approve PENDING.
// ---------------------------------------------------------------------------

function sslcBase() {
  return `${env.payments.publicApiUrl.replace(/\/$/, '')}/api/payments/sslcommerz`;
}

function sslcUrls() {
  const b = sslcBase();
  return { success: `${b}/success`, fail: `${b}/fail`, cancel: `${b}/cancel`, ipn: `${b}/ipn` };
}

// POST /api/payments/sslcommerz/create { registrationId }
async function sslcInitiate(registrationId) {
  const reg = await db.query(
    'SELECT id, email, status, payment_status, snapshot FROM registrations WHERE id = $1',
    [registrationId]
  );
  if (reg.rowCount === 0) throw ApiError.notFound('Registration not found');
  if (reg.rows[0].payment_status === 'PAID') throw ApiError.conflict('This registration is already paid');
  if (reg.rows[0].status === 'REJECTED') {
    throw ApiError.conflict('This application was rejected — please submit a fresh application to pay.');
  }

  const existing = await db.query(
    `SELECT * FROM payments WHERE registration_id = $1 AND provider = 'sslcommerz' AND status = 'INITIATED'
     AND created_at > NOW() - INTERVAL '1 hour' ORDER BY created_at DESC LIMIT 1`,
    [registrationId]
  );
  if (existing.rowCount > 0) return publicPayment(existing.rows[0]);

  const amount = fee();
  const merchantInvoiceNumber = invoiceNo(registrationId);
  const snap = reg.rows[0].snapshot || {};
  const customer = {
    name: snap.name || 'Club Applicant',
    email: reg.rows[0].email,
    phone: snap.phone || undefined,
    address: snap.address || undefined,
  };

  const created = await sslcommerz.initPayment({
    amount,
    tranId: merchantInvoiceNumber,
    customer,
    urls: sslcUrls(),
  });
  if (!created.ok || !created.data?.GatewayPageURL) {
    throw ApiError.badRequest(`SSLCommerz payment creation failed: ${created.error || 'unknown error'}`);
  }

  const r = await db.query(
    `INSERT INTO payments(registration_id, provider, amount, currency, merchant_invoice_no,
      payer_reference, gateway_url, status)
     VALUES ($1,'sslcommerz',$2,'BDT',$3,$4,$5,'INITIATED') RETURNING *`,
    [registrationId, amount, merchantInvoiceNumber, reg.rows[0].email, created.data.GatewayPageURL]
  );
  await audit.record(db, {
    actorType: 'system',
    action: 'payment.initiated',
    entity: 'payment',
    entityId: r.rows[0].id,
    meta: { registrationId, invoice: merchantInvoiceNumber, provider: 'sslcommerz' },
  });
  return publicPayment(r.rows[0]);
}

// Shared settle: mark COMPLETED + PAID + auto-approve PENDING (same policy as bKash).
// Approval failure never un-completes the payment (money is verified).
async function settleVerifiedSslc(row, { bankTranId, valId, cardType, raw }) {
  await db.withTransaction(async (client) => {
    await client.query(
      `UPDATE payments SET status = 'COMPLETED', bank_tran_id = $2, trx_id = COALESCE(trx_id, $2),
        val_id = $3, card_type = $4, raw_callback = $5 WHERE id = $1`,
      [row.id, bankTranId || null, valId || null, cardType || null, raw || {}]
    );
    await client.query(`UPDATE registrations SET payment_status = 'PAID' WHERE id = $1`, [row.registration_id]);
    await audit.record(client, {
      actorType: 'system',
      action: 'payment.completed',
      entity: 'payment',
      entityId: row.id,
      meta: { registrationId: row.registration_id, bankTranId, amount: String(row.amount), provider: 'sslcommerz' },
    });
  });

  let approved = false;
  let member = null;
  try {
    const regNow = await db.query('SELECT status, member_id FROM registrations WHERE id = $1', [
      row.registration_id,
    ]);
    const st = regNow.rows[0]?.status;
    if (st === 'PENDING') {
      const out = await registrations.approve(
        row.registration_id,
        null,
        'Auto-approved on verified SSLCommerz payment'
      );
      approved = true;
      member = out.member;
    } else if (st === 'APPROVED' && regNow.rows[0]?.member_id) {
      const m = await db.query('SELECT membership_id FROM members WHERE id = $1', [
        regNow.rows[0].member_id,
      ]);
      if (m.rowCount > 0) {
        approved = true;
        member = m.rows[0];
      }
    }
  } catch (err) {
    // eslint-disable-next-line no-console
    console.error('[payments] sslcommerz auto-approve failed:', err.message);
  }
  return { payment: { ...(await fresh(row.id)), status: 'COMPLETED' }, approved, member };
}

async function sslcFail(row, next) {
  await db.query(`UPDATE payments SET status = $2 WHERE id = $1`, [row.id, next]);
  return { payment: { ...(await fresh(row.id)), status: next } };
}

// POST bodies from SSLCommerz (form): { tran_id, val_id?, status?, amount?, currency?, bank_tran_id?, card_type? }
async function handleSslcCallback(source, body) {
  const tranId = String(body?.tran_id || body?.tranId || '').trim();
  if (!tranId) throw ApiError.badRequest('Missing tran_id in callback');
  const found = await db.query('SELECT * FROM payments WHERE merchant_invoice_no = $1', [tranId]);
  if (found.rowCount === 0) throw ApiError.notFound('Unknown payment');
  const row = found.rows[0];
  if (row.provider !== 'sslcommerz') throw ApiError.badRequest('Not an SSLCommerz payment');
  if (row.status !== 'INITIATED') {
    return { payment: publicPayment(row) }; // already settled — idempotent replay
  }
  if (source === 'cancel') return sslcFail(row, 'CANCELLED');
  if (source === 'fail') return sslcFail(row, 'FAILED');

  // success + ipn: status must look valid AND the validation API must confirm.
  const postedStatus = String(body?.status || '').toUpperCase();
  const valId = String(body?.val_id || body?.valId || '').trim();
  if (source === 'success' && postedStatus && !['VALID', 'VALIDATED'].includes(postedStatus)) {
    return sslcFail(row, 'FAILED');
  }
  if (!valId) {
    await db.query(`UPDATE payments SET status = 'FAILED', raw_callback = $2 WHERE id = $1`, [
      row.id,
      body && typeof body === 'object' ? body : {},
    ]);
    return { payment: { ...(await fresh(row.id)), status: 'FAILED' }, error: 'Missing val_id — cannot verify' };
  }
  const v = await sslcommerz.validatePayment(valId);
  const d = v.data || {};
  const verified =
    v.ok &&
    ['VALID', 'VALIDATED'].includes(String(d.status || '').toUpperCase()) &&
    String(d.tran_id) === String(row.merchant_invoice_no) &&
    String(d.amount) === String(row.amount) &&
    (d.currency || 'BDT') === 'BDT';

  if (!verified) {
    await db.query(`UPDATE payments SET status = 'FAILED', raw_callback = $2 WHERE id = $1`, [
      row.id,
      d && typeof d === 'object' ? d : {},
    ]);
    const error = v.error || `verification mismatch (status=${d.status}, amount=${d.amount})`;
    return { payment: { ...(await fresh(row.id)), status: 'FAILED' }, error };
  }
  return settleVerifiedSslc(row, {
    bankTranId: d.bank_tran_id || d.bankTranId || null,
    valId,
    cardType: d.card_type || d.cardType || null,
    raw: d,
  });
}

module.exports = {
  initiate,
  handleCallback,
  getStatus,
  adminList,
  verifyTrxId,
  fee,
  publicPayment,
  sslcInitiate,
  handleSslcCallback,
};
