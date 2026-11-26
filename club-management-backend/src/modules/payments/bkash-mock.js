'use strict';

// Local bKash simulator used when BKASH_MOCK=true (development only).
// It mirrors the real client's { ok, status, data, error } contract so the
// rest of the payment service runs unchanged — including execute verification,
// settlement, audit logging and auto-approval.
//
// No network calls and no real money. The mock checkout page (served by the
// payments controller) links back to the real /api/payments/bkash/callback,
// which calls this module's executePayment().

const crypto = require('crypto');
const env = require('../../config/env');

const mockPayments = new Map();

function cfg() {
  return env.payments;
}

function isConfigured() {
  return Boolean(cfg().mock) && env.nodeEnv !== 'production';
}

function isMock() {
  return true;
}

function checkoutURL(paymentID) {
  const base = cfg().publicApiUrl.replace(/\/$/, '');
  return `${base}/api/payments/mock/bkash/checkout?paymentID=${encodeURIComponent(paymentID)}`;
}

async function grant() {
  if (!isConfigured()) {
    return { ok: false, status: 0, data: null, error: 'bKash mock is disabled in production' };
  }
  return { ok: true, status: 200, data: { id_token: 'mock-bkash-token', expires_in: 3600, mock: true } };
}

async function createPayment({ amount, currency = 'BDT', merchantInvoiceNumber, payerReference }) {
  if (!isConfigured()) {
    return { ok: false, status: 0, data: null, error: 'bKash mock is disabled in production' };
  }
  const paymentID = `MOCKPAY-${crypto.randomUUID()}`;
  const trxID = `MOCKTRX-${crypto.randomBytes(6).toString('hex').toUpperCase()}`;
  mockPayments.set(paymentID, {
    paymentID,
    trxID,
    amount: String(amount),
    currency,
    merchantInvoiceNumber,
    payerReference,
    status: 'Created',
    createdAt: new Date().toISOString(),
  });
  return {
    ok: true,
    status: 200,
    data: {
      paymentID,
      bkashURL: checkoutURL(paymentID),
      statusCode: '0000',
      statusMessage: 'Successful',
      mock: true,
    },
  };
}

// context is supplied by the service from the DB row, so a success callback
// still works after a dev-server restart clears the in-memory map.
async function executePayment(paymentID, context = {}) {
  if (!isConfigured()) {
    return { ok: false, status: 0, data: null, error: 'bKash mock is disabled in production' };
  }
  const stored = mockPayments.get(paymentID);
  const amount = stored?.amount ?? context.amount;
  const currency = stored?.currency ?? context.currency ?? 'BDT';
  const merchantInvoiceNumber = stored?.merchantInvoiceNumber ?? context.merchantInvoiceNumber;
  if (!merchantInvoiceNumber) {
    return { ok: false, status: 404, data: null, error: 'Mock payment not found' };
  }
  const trxID = stored?.trxID || `MOCKTRX-${crypto.randomBytes(6).toString('hex').toUpperCase()}`;
  if (stored) {
    stored.status = 'Completed';
    stored.executedAt = new Date().toISOString();
  }
  return {
    ok: true,
    status: 200,
    data: {
      paymentID,
      transactionStatus: 'Completed',
      trxID,
      amount,
      currency,
      merchantInvoiceNumber,
      payerReference: stored?.payerReference ?? context.payerReference,
      statusCode: '0000',
      statusMessage: 'Successful',
      mock: true,
    },
  };
}

async function searchTransaction(trxID) {
  if (!isConfigured()) {
    return { ok: false, status: 0, data: null, error: 'bKash mock is disabled in production' };
  }
  const record = [...mockPayments.values()].find((p) => p.trxID === trxID);
  if (!record) {
    return { ok: false, status: 404, data: null, error: 'Mock transaction not found' };
  }
  return {
    ok: true,
    status: 200,
    data: {
      trxID,
      transactionStatus: 'Completed',
      amount: record.amount,
      currency: record.currency,
      merchantInvoiceNumber: record.merchantInvoiceNumber,
      mock: true,
    },
  };
}

function getMockPayment(paymentID) {
  const record = mockPayments.get(paymentID);
  return record ? { ...record } : null;
}

function _resetCache() {
  mockPayments.clear();
}

module.exports = {
  grant,
  createPayment,
  executePayment,
  searchTransaction,
  getMockPayment,
  isConfigured,
  isMock,
  _resetCache,
};
