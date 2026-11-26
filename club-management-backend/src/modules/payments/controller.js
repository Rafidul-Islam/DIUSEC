'use strict';

const env = require('../../config/env');
const asyncHandler = require('../../utils/asyncHandler');
const ApiError = require('../../utils/ApiError');
const { success, paginated } = require('../../utils/ApiResponse');
const service = require('./service');
const bkash = require('./bkash');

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
    return res.redirect(302, `${base}?status=error&provider=bkash`);
  }
  const p = outcome.payment || {};
  const base = `${env.frontendUrl[0]}/payment/result`;
  const qs = new URLSearchParams({
    status: p.status === 'INITIATED' ? 'error' : String(p.status || 'FAILED').toLowerCase(),
    provider: 'bkash',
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
  const sslcommerz = require('./sslcommerz');
  return success(res, {
    provider: 'bkash', // legacy single-provider field (kept for old clients)
    providers: ['bkash', 'sslcommerz'],
    feeBdt: service.fee(),
    currency: 'BDT',
    bkash: { enabled: bkash.isConfigured(), mock: bkash.isMock() },
    sslcommerz: { enabled: sslcommerz.isConfigured(), sandbox: env.payments.sslcommerz.sandbox },
  });
});

function escapeHtml(value) {
  return String(value ?? '').replace(/[&<>"']/g, (ch) => {
    const map = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' };
    return map[ch];
  });
}

// Local simulator page used only when BKASH_MOCK=true. It links back to the
// same callback the real gateway would use, so the rest of the flow is real.
const mockCheckout = asyncHandler(async (req, res) => {
  if (!bkash.isMock()) throw ApiError.notFound('Mock bKash checkout is not enabled');
  const paymentID = String(req.query.paymentID || '').trim();
  if (!paymentID) throw ApiError.badRequest('paymentID is required');
  const payment = typeof bkash.getMockPayment === 'function' ? bkash.getMockPayment(paymentID) : null;
  const callbackBase = `${env.payments.publicApiUrl.replace(/\/$/, '')}/api/payments/bkash/callback`;
  const link = (status) =>
    `${callbackBase}?paymentID=${encodeURIComponent(paymentID)}&status=${status}`;
  const amount = payment?.amount ? `৳${escapeHtml(payment.amount)} BDT` : '—';
  const invoice = payment?.merchantInvoiceNumber ? escapeHtml(payment.merchantInvoiceNumber) : '—';

  const html = `<!doctype html>
<html lang="en">
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1" />
  <title>bKash Sandbox Simulator</title>
  <style>
    :root { color-scheme: dark; }
    * { box-sizing: border-box; }
    body {
      margin: 0; min-height: 100vh; display: grid; place-items: center;
      background: #0b1120; color: #e2e8f0; padding: 24px;
      font-family: ui-sans-serif, system-ui, -apple-system, "Segoe UI", sans-serif;
    }
    .card {
      width: min(520px, 100%); background: #111827; border: 1px solid #334155;
      border-radius: 20px; padding: 32px; box-shadow: 0 24px 70px rgba(0,0,0,.45);
    }
    .badge {
      display: inline-block; padding: 4px 10px; border-radius: 999px;
      background: #e2136e1a; border: 1px solid #e2136e66; color: #f472b6;
      font-size: 11px; font-weight: 800; letter-spacing: .14em;
    }
    h1 { margin: 14px 0 6px; font-size: 24px; letter-spacing: -.02em; }
    .muted { margin: 0 0 22px; color: #94a3b8; font-size: 13px; line-height: 1.55; }
    dl {
      display: grid; grid-template-columns: auto 1fr; gap: 10px 16px;
      margin: 0 0 24px; padding: 16px; background: #0f172a;
      border: 1px solid #1e293b; border-radius: 14px; font-size: 13px;
    }
    dt { color: #64748b; }
    dd { margin: 0; color: #e2e8f0; font-family: ui-monospace, monospace; word-break: break-all; }
    .actions { display: grid; gap: 10px; }
    .btn {
      display: block; text-align: center; text-decoration: none; font-weight: 700;
      font-size: 14px; padding: 13px 16px; border-radius: 12px; border: 1px solid transparent;
      transition: filter .15s ease;
    }
    .btn:hover { filter: brightness(1.12); }
    .success { background: #e2136e; color: white; }
    .cancel { background: #1e293b; color: #e2e8f0; border-color: #334155; }
    .fail { background: transparent; color: #f87171; border-color: #7f1d1d; }
    .foot { margin: 20px 0 0; color: #64748b; font-size: 12px; line-height: 1.5; }
    code { color: #f9a8d4; }
  </style>
</head>
<body>
  <main class="card">
    <span class="badge">TEST MODE · NO REAL MONEY</span>
    <h1>bKash Sandbox Simulator</h1>
    <p class="muted">
      This local page replaces the bKash checkout screen while
      <code>BKASH_MOCK=true</code>. Completing it calls the same server callback
      and execute-verification path used by the real gateway.
    </p>
    <dl>
      <dt>Amount</dt><dd>${amount}</dd>
      <dt>Invoice</dt><dd>${invoice}</dd>
      <dt>paymentID</dt><dd>${escapeHtml(paymentID)}</dd>
    </dl>
    <div class="actions">
      <a class="btn success" href="${link('success')}">Complete payment</a>
      <a class="btn cancel" href="${link('cancel')}">Cancel payment</a>
      <a class="btn fail" href="${link('failure')}">Simulate failure</a>
    </div>
    <p class="foot">
      Success will mark the registration PAID and auto-approve it with a membership ID.
      Cancel/failure leaves the registration unpaid.
    </p>
  </main>
</body>
</html>`;

  return res.status(200).type('html').send(html);
});

const sslcInitiate = asyncHandler(async (req, res) => {
  const payment = await service.sslcInitiate(req.body.registrationId);
  return success(res, { payment }, 201);
});

// SSLCommerz POSTs here (success/fail/cancel/ipn). Settle server-side, 302 to frontend.
function sslcRedirect(res, outcome, provider = 'sslcommerz') {
  const p = outcome.payment || {};
  const base = `${env.frontendUrl[0]}/payment/result`;
  const qs = new URLSearchParams({
    status: String(p.status || 'FAILED').toLowerCase(),
    provider,
    invoice: p.merchantInvoiceNo || '',
    ...(p.trxId ? { trxId: p.trxId } : {}),
    ...(outcome.approved ? { approved: '1' } : {}),
    ...(outcome.member?.membership_id ? { memberId: outcome.member.membership_id } : {}),
  });
  return res.redirect(302, `${base}?${qs.toString()}`);
}

const sslcSuccess = asyncHandler(async (req, res) => {
  try {
    const outcome = await service.handleSslcCallback('success', req.body);
    return sslcRedirect(res, outcome);
  } catch (err) {
    const base = `${env.frontendUrl[0]}/payment/result`;
    return res.redirect(302, `${base}?status=error&provider=sslcommerz`);
  }
});

const sslcFail = asyncHandler(async (req, res) => {
  try {
    const outcome = await service.handleSslcCallback('fail', req.body);
    return sslcRedirect(res, outcome);
  } catch (err) {
    const base = `${env.frontendUrl[0]}/payment/result`;
    return res.redirect(302, `${base}?status=error&provider=sslcommerz`);
  }
});

const sslcCancel = asyncHandler(async (req, res) => {
  try {
    const outcome = await service.handleSslcCallback('cancel', req.body);
    return sslcRedirect(res, outcome);
  } catch (err) {
    const base = `${env.frontendUrl[0]}/payment/result`;
    return res.redirect(302, `${base}?status=error&provider=sslcommerz`);
  }
});

const sslcIpn = asyncHandler(async (req, res) => {
  try {
    await service.handleSslcCallback('ipn', req.body);
    return res.status(200).send('OK');
  } catch {
    // IPN has no browser to redirect — always 200 so SSLCommerz stops retrying.
    return res.status(200).send('OK');
  }
});

module.exports = {
  initiate,
  callback,
  getStatus,
  config,
  mockCheckout,
  sslcInitiate,
  sslcSuccess,
  sslcFail,
  sslcCancel,
  sslcIpn,
};
