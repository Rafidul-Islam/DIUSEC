'use strict';

// Low-level SSLCommerz client (init + server-side validation).
// All endpoint hosts live here so sandbox→live touches exactly one file.
// Uses global fetch (Node 20+) — no new deps.
// Never throws for transport errors; callers decide via { ok, status, data }.
//
// Docs flow: init (we POST form, get GatewayPageURL) → (user pays on
// SSLCommerz) → success/fail/cancel/ipn POSTs to us → we VALIDATE via
// the validation API with val_id, never trusting the POST alone.
// Sandbox: https://developer.sslcommerz.com
//   init:      https://sandbox.sslcommerz.com/gwprocess/v4/api.php
//   validate:  https://sandbox.sslcommerz.com/validator/api/validationserverAPI.php
// Live: replace sandbox host with https://securepay.sslcommerz.com

const env = require('../../config/env');

function cfg() {
  return env.payments.sslcommerz;
}

function host() {
  return cfg().sandbox
    ? 'https://sandbox.sslcommerz.com'
    : 'https://securepay.sslcommerz.com';
}

function isConfigured() {
  return Boolean(cfg().storeId && cfg().storePasswd);
}

// POST form → { status: 'SUCCESS', GatewayPageURL, sessionkey, ... }
async function initPayment({ amount, tranId, customer, urls, productName = 'Club membership fee' }) {
  if (!isConfigured()) {
    return { ok: false, status: 0, data: null, error: 'SSLCommerz not configured (SSLCZ_STORE_ID/PASSWD missing)' };
  }
  const form = new URLSearchParams({
    store_id: cfg().storeId,
    store_passwd: cfg().storePasswd,
    total_amount: String(amount),
    currency: 'BDT',
    tran_id: tranId,
    success_url: urls.success,
    fail_url: urls.fail,
    cancel_url: urls.cancel,
    ipn_url: urls.ipn,
    cus_name: customer.name || 'Club Applicant',
    cus_email: customer.email || 'no-email@example.com',
    cus_add1: customer.address || 'Dhaka',
    cus_city: customer.city || 'Dhaka',
    cus_country: 'Bangladesh',
    cus_phone: customer.phone || '01XXXXXXXXX',
    shipping_method: 'NO',
    product_name: productName,
    product_category: 'Club Membership',
    product_profile: 'general',
  });
  let res;
  try {
    res = await fetch(`${host()}/gwprocess/v4/api.php`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body: form.toString(),
    });
  } catch (err) {
    return { ok: false, status: 0, data: null, error: `SSLCommerz unreachable: ${err.message}` };
  }
  let data = null;
  try {
    data = await res.json();
  } catch {
    // non-JSON body
  }
  if (!res.ok || !data || data.status !== 'SUCCESS' || !data.GatewayPageURL) {
    const msg = (data && (data.failedreason || data.message)) || `SSLCommerz HTTP ${res.status}`;
    return { ok: false, status: res.status, data, error: msg };
  }
  return { ok: true, status: res.status, data };
}

// GET validation API → { status: 'VALID'|'VALIDATED'|..., tran_id, amount, currency, bank_tran_id, ... }
async function validatePayment(valId) {
  if (!isConfigured()) {
    return { ok: false, status: 0, data: null, error: 'SSLCommerz not configured (SSLCZ_STORE_ID/PASSWD missing)' };
  }
  const q = new URLSearchParams({
    val_id: String(valId),
    store_id: cfg().storeId,
    store_passwd: cfg().storePasswd,
    format: 'json',
  });
  let res;
  try {
    res = await fetch(`${host()}/validator/api/validationserverAPI.php?${q.toString()}`, {
      method: 'GET',
      headers: { Accept: 'application/json' },
    });
  } catch (err) {
    return { ok: false, status: 0, data: null, error: `SSLCommerz unreachable: ${err.message}` };
  }
  let data = null;
  try {
    data = await res.json();
  } catch {
    // non-JSON body
  }
  if (!res.ok || !data) {
    return { ok: false, status: res.status, data, error: `SSLCommerz HTTP ${res.status}` };
  }
  return { ok: true, status: res.status, data };
}

module.exports = { initPayment, validatePayment, isConfigured, host };
