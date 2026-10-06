'use strict';

const db = require('../../config/db');
const env = require('../../config/env');
const ApiError = require('../../utils/ApiError');
const audit = require('../audit/service');
const bkash = require('./bkash');
const registrations = require('../registrations/service');

function fee() {
  // Canonical "200.00" string — compared exactly, never via floats.
  return Number(env.payments.feeBdt).toFixed(2);
}

function callbackURL() {
  return `${env.payments.publicApiUrl.replace(/\/$/, '')}/api/payments/bkash/callback`;
}

function invoiceNo(registrationId) {
  return `REG-${String(registrationId).replace(/-/g, '').slice(0, 8).toUpperCase()}-${Date.now()}`;
}

function publicPayment(row) {
  if (!row) return null;
  return {
    id: row.id,
    status: row.status,
    amount: row.amount,
    currency: row.currency,
    merchantInvoiceNo: row.merchant_invoice_no,
    trxId: row.trx_id,
    bkashUrl: row.status === 'INITIATED' ? row.bkash_url : undefined,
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
// Returns { redirect, payment } — the controller issues the 302.
async function handleCallback({ paymentID, status }) {
  const fail = async (row, next) => {
    await db.query(`UPDATE payments SET status = $2 WHERE id = $1`, [row.id, next]);
    return { payment: { ...(await fresh(row.id)), status: next } };
  };
  if (!paymentID) throw ApiError.badRequest('Missing paymentID in callback');

  const found = await db.query('SELECT * FROM payments WHERE bkash_payment_id = $1', [paymentID]);
  if (found.rowCount === 0) throw ApiError.notFound('Unknown payment');
  const row = found.rows[0];
  if (row.status !== 'INITIATED') {
    return { payment: publicPayment(row) }; // already settled — idempotent replay
  }
  if (status !== 'success') {
    const next = status === 'cancel' ? 'CANCELLED' : status === 'failure' ? 'FAILED' : 'EXPIRED';
    const out = await fail(row, next);
    return { payment: out.payment };
  }

  // status=success only means the user authorized — VERIFY via execute.
  const exec = await bkash.executePayment(paymentID);
  const d = exec.data || {};
  const verified =
    exec.ok &&
    d.transactionStatus === 'Completed' &&
    String(d.amount) === String(row.amount) &&
    (d.currency || 'BDT') === 'BDT' &&
    d.merchantInvoiceNumber === row.merchant_invoice_no;

  if (!verified) {
    await db.query(`UPDATE payments SET status = 'FAILED', raw_callback = $2 WHERE id = $1`, [
      row.id,
      d && typeof d === 'object' ? d : {},
    ]);
    const error =
      exec.error || `verification mismatch (status=${d.transactionStatus}, amount=${d.amount})`;
    return { payment: { ...(await fresh(row.id)), status: 'FAILED' }, error };
  }

  await db.withTransaction(async (client) => {
    await client.query(
      `UPDATE payments SET status = 'COMPLETED', trx_id = $2, raw_callback = $3 WHERE id = $1`,
      [row.id, d.trxID, d]
    );
    await client.query(`UPDATE registrations SET payment_status = 'PAID' WHERE id = $1`, [row.registration_id]);
    await audit.record(client, {
      actorType: 'system',
      action: 'payment.completed',
      entity: 'payment',
      entityId: row.id,
      meta: { registrationId: row.registration_id, trxId: d.trxID, amount: String(row.amount) },
    });
  });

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

module.exports = { initiate, handleCallback, getStatus, adminList, verifyTrxId, fee, publicPayment };
