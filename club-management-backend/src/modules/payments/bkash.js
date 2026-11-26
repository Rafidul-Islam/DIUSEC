'use strict';

// Low-level bKash tokenized-checkout client (API v1.2.0-beta).
// All endpoint paths live here in one place so sandbox→live or version
// changes touch exactly one file. Uses global fetch (Node 20+) — no new deps.
// Never throws for transport errors; callers decide via { ok, status, data }.
//
// Docs flow: grant → create → (user pays at bkashURL) → callback → execute.
// Verification ALWAYS happens on the execute response, never on callback params.

const env = require('../../config/env');

function cfg() {
  return env.payments;
}

function base() {
  return cfg().baseUrl.replace(/\/$/, '');
}

function isConfigured() {
  const c = cfg();
  return Boolean(c.appKey && c.appSecret && c.username && c.password);
}

function isMock() {
  return false;
}

// Short-lived grant-token cache. Re-granted when missing/expired or on 401.
let cached = { token: null, expiresAt: 0 };

function clearToken() {
  cached = { token: null, expiresAt: 0 };
}

async function bkashFetch(path, { method = 'POST', token, body, username, password } = {}) {
  const headers = { 'Content-Type': 'application/json', Accept: 'application/json' };
  if (token) {
    headers.Authorization = token;
    if (cfg().appKey) headers['X-APP-Key'] = cfg().appKey;
  }
  if (username) {
    headers.username = username;
    headers.password = password;
  }
  let res;
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), cfg().timeoutMs || 15000);
  try {
    res = await fetch(`${base()}${path}`, {
      method,
      headers,
      body: body === undefined ? undefined : JSON.stringify(body),
      signal: controller.signal,
    });
  } catch (err) {
    const reason = err.name === 'AbortError' ? 'request timed out' : err.message;
    return { ok: false, status: 0, data: null, error: `bKash unreachable: ${reason}` };
  } finally {
    clearTimeout(timeout);
  }
  let data = null;
  try {
    data = await res.json();
  } catch {
    // non-JSON body
  }
  if (!res.ok) {
    const msg = (data && (data.errorMessage || data.message)) || `bKash HTTP ${res.status}`;
    return { ok: false, status: res.status, data, error: msg };
  }
  return { ok: true, status: res.status, data };
}

async function grant() {
  const c = cfg();
  if (!isConfigured()) {
    return {
      ok: false,
      status: 0,
      data: null,
      error: 'bKash not configured (BKASH_APP_KEY/APP_SECRET/USERNAME/PASSWORD missing)',
    };
  }
  if (cached.token && Date.now() < cached.expiresAt) {
    return { ok: true, status: 200, data: { id_token: cached.token, cached: true } };
  }
  const r = await bkashFetch('/token/grant', {
    username: c.username,
    password: c.password,
    body: { app_key: c.appKey, app_secret: c.appSecret },
  });
  if (!r.ok || !r.data?.id_token) {
    return { ok: false, status: r.status, data: r.data, error: r.error || 'bKash grant failed (no id_token)' };
  }
  const ttlMs = Math.max((Number(r.data.expires_in) || 3600) - 60, 60) * 1000;
  cached = { token: r.data.id_token, expiresAt: Date.now() + ttlMs };
  return { ok: true, status: r.status, data: r.data };
}

// Runs fn(token) once; on 401 clears the grant and retries once.
async function withToken(fn) {
  const g = await grant();
  if (!g.ok) return g;
  let r = await fn(g.data.id_token);
  if (!r.ok && r.status === 401) {
    clearToken();
    const g2 = await grant();
    if (!g2.ok) return g2;
    r = await fn(g2.data.id_token);
  }
  return r;
}

async function createPayment({ amount, currency = 'BDT', merchantInvoiceNumber, payerReference, callbackURL, intent = 'sale', mode = '0011' }) {
  return withToken((token) =>
    bkashFetch('/create', {
      token,
      body: {
        mode,
        payerReference,
        callbackURL,
        amount,
        currency,
        intent,
        merchantInvoiceNumber,
      },
    })
  );
}

// context is optional extra data used only by the mock client.
async function executePayment(paymentID, _context) {
  return withToken((token) => bkashFetch('/execute', { token, body: { paymentID } }));
}

// Looks up a wallet trxID (e.g. manually entered transaction IDs).
async function searchTransaction(trxID) {
  return withToken((token) => bkashFetch('/search/transaction', { token, body: { trxID } }));
}

// Test seam: reset the in-memory grant cache.
function _resetCache() {
  clearToken();
}

const realClient = {
  grant,
  createPayment,
  executePayment,
  searchTransaction,
  isConfigured,
  isMock,
  _resetCache,
};

// Select the simulator only in non-production environments. If someone sets
// BKASH_MOCK=true in production we fall through to the real client, which
// still refuses to run with missing credentials.
if (cfg().mock && env.nodeEnv === 'production') {
  // eslint-disable-next-line no-console
  console.error('[bkash] BKASH_MOCK=true ignored in production');
}

module.exports = cfg().mock && env.nodeEnv !== 'production' ? require('./bkash-mock') : realClient;
