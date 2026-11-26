// Centralized client for the Club Management backend.
// Base URL comes from Vite env: VITE_API_URL (see .env.example).
// Backend envelope: { success: true, data } / { success: false, error: { message, details } }

export const API_BASE_URL = (import.meta.env.VITE_API_URL || "http://localhost:3000").replace(/\/$/, "");

function randomKey() {
  if (typeof crypto !== "undefined" && crypto.randomUUID) return crypto.randomUUID();
  return `${Date.now()}-${Math.random().toString(36).slice(2)}`;
}

async function parseBody(res) {
  return res.json().catch(() => ({}));
}

function toError(body, fallback) {
  if (body && body.success === false && body.error) {
    const { message, details } = body.error;
    if (Array.isArray(details) && details.length > 0) {
      return new Error(details.map((d) => (d.path ? `${d.path}: ${d.message}` : d.message)).join("; "));
    }
    if (message) return new Error(message);
  }
  if (body && (body.error || body.message)) return new Error(body.error || body.message);
  return new Error(fallback);
}

/**
 * Submit a membership application.
 * Backend contract: POST /api/registrations { name, email, phone?, address?, department?, institutionalId, profile? }
 * Returns the public DTO: { id, status: "PENDING", email, name, createdAt }.
 */
export async function submitRegistration(payload, idempotencyKey = randomKey()) {
  const res = await fetch(`${API_BASE_URL}/api/registrations`, {
    method: "POST",
    headers: { "Content-Type": "application/json", "Idempotency-Key": idempotencyKey },
    body: JSON.stringify(payload),
  });
  const body = await parseBody(res);
  if (!res.ok || body.success === false) throw toError(body, "Failed to submit registration");
  return body.data.registration;
}

/** Check application status. Backend requires BOTH the reference id and the applicant email. */
export async function getRegistrationStatus(id, email) {
  const res = await fetch(
    `${API_BASE_URL}/api/registrations/${encodeURIComponent(id)}/status?email=${encodeURIComponent(email)}`
  );
  const body = await parseBody(res);
  if (!res.ok || body.success === false) throw toError(body, "Registration not found");
  return body.data;
}

/** Public notice board — backend returns PUBLISHED events only. */
export async function listEvents({ search, upcoming, past, from, to, page = 1, limit = 9 } = {}) {
  const q = new URLSearchParams();
  if (search) q.set("search", search);
  if (upcoming) q.set("upcoming", "true");
  if (past) q.set("past", "true");
  if (from) q.set("from", from);
  if (to) q.set("to", to);
  q.set("page", String(page));
  q.set("limit", String(limit));
  const res = await fetch(`${API_BASE_URL}/api/events?${q.toString()}`);
  const body = await parseBody(res);
  if (!res.ok || body.success === false) throw toError(body, "Failed to load events");
  return { events: body.data, meta: body.meta };
}

/** Single published event detail (drafts → 404, same as missing). */
export async function getEvent(id) {
  const res = await fetch(`${API_BASE_URL}/api/events/${encodeURIComponent(id)}`);
  const body = await parseBody(res);
  if (!res.ok || body.success === false) throw toError(body, "Event not found");
  return body.data.event;
}

// ---------------------------------------------------------------------------
// Payments. Amounts live on the server (MEMBERSHIP_FEE_BDT) — the client
// only picks the registration, then follows the returned gateway URL
// (bkashUrl for bKash, gatewayUrl for SSLCommerz).
// ---------------------------------------------------------------------------

/** Public fee info + enabled providers: { providers, feeBdt, currency, bkash, sslcommerz }. */
export async function getPaymentConfig() {
  const res = await fetch(`${API_BASE_URL}/api/payments/config`);
  const body = await parseBody(res);
  if (!res.ok || body.success === false) throw toError(body, "Failed to load payment info");
  return body.data;
}

/** Start a bKash payment for a registration → { id, status, bkashUrl/gatewayUrl, ... }. */
export async function createBkashPayment(registrationId) {
  const res = await fetch(`${API_BASE_URL}/api/payments/bkash/create`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ registrationId }),
  });
  const body = await parseBody(res);
  if (!res.ok || body.success === false) throw toError(body, "Failed to start bKash payment");
  return body.data.payment;
}

/** Start an SSLCommerz payment (cards/bKash/Nagad) → { id, status, gatewayUrl, ... }. */
export async function createSslcommerzPayment(registrationId) {
  const res = await fetch(`${API_BASE_URL}/api/payments/sslcommerz/create`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ registrationId }),
  });
  const body = await parseBody(res);
  if (!res.ok || body.success === false) throw toError(body, "Failed to start card payment");
  return body.data.payment;
}

/** Payment status lookup: { id, status, amount, trxId, ... }. */
export async function getPaymentStatus(id) {
  const res = await fetch(`${API_BASE_URL}/api/payments/${encodeURIComponent(id)}/status`);
  const body = await parseBody(res);
  if (!res.ok || body.success === false) throw toError(body, "Payment not found");
  return body.data.payment;
}

// ---------------------------------------------------------------------------
// Admin API (all calls require an admin JWT from adminLogin).
// ---------------------------------------------------------------------------

function adminHeaders(token, extra = {}) {
  return { "Content-Type": "application/json", Authorization: `Bearer ${token}`, ...extra };
}

async function adminFetch(token, path, { method = "GET", body, query } = {}) {
  const qs = query ? `?${new URLSearchParams(query).toString()}` : "";
  const res = await fetch(`${API_BASE_URL}/api/admin${path}${qs}`, {
    method,
    headers: adminHeaders(token),
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  const data = await parseBody(res);
  if (!res.ok || data.success === false) {
    const err = toError(data, "Admin request failed");
    err.status = res.status;
    throw err;
  }
  return data.data;
}

/** Admin login → { admin, accessToken, refreshToken }. Role comes from the backend JWT. */
export async function adminLogin(email, password) {
  const res = await fetch(`${API_BASE_URL}/api/auth/admin/login`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ email, password }),
  });
  const body = await parseBody(res);
  if (!res.ok || body.success === false) throw toError(body, "Invalid credentials");
  return body.data;
}

export const adminStats = (token) => adminFetch(token, "/dashboard/stats");

export async function adminListRegistrationsPaged(token, opts = {}) {
  const qs = { page: String(opts.page || 1), limit: String(opts.limit || 10) };
  if (opts.status) qs.status = opts.status;
  if (opts.search) qs.search = opts.search;
  const res = await fetch(`${API_BASE_URL}/api/admin/registrations?${new URLSearchParams(qs)}`, {
    headers: adminHeaders(token),
  });
  const body = await parseBody(res);
  if (!res.ok || body.success === false) throw toError(body, "Failed to load registrations");
  return { rows: body.data, meta: body.meta };
}

export const adminApproveRegistration = (token, id, note) =>
  adminFetch(token, `/registrations/${encodeURIComponent(id)}/approve`, { method: "PATCH", body: { note: note || null } });

export const adminRejectRegistration = (token, id, note) =>
  adminFetch(token, `/registrations/${encodeURIComponent(id)}/reject`, { method: "PATCH", body: { note: note || null } });

export async function adminListMembersPaged(token, { status, search, page = 1, limit = 10 } = {}) {
  const qs = { page: String(page), limit: String(limit) };
  if (status) qs.status = status;
  if (search) qs.search = search;
  const res = await fetch(`${API_BASE_URL}/api/admin/members?${new URLSearchParams(qs)}`, {
    headers: adminHeaders(token),
  });
  const body = await parseBody(res);
  if (!res.ok || body.success === false) throw toError(body, "Failed to load members");
  return { rows: body.data, meta: body.meta };
}

export const adminGetMember = (token, id) =>
  adminFetch(token, `/members/${encodeURIComponent(id)}`);

export const adminUpdateMember = (token, id, patch) =>
  adminFetch(token, `/members/${encodeURIComponent(id)}`, { method: "PATCH", body: patch });
export const adminUpdateMemberStatus = (token, id, status) =>
  adminFetch(token, `/members/${encodeURIComponent(id)}/status`, { method: "PATCH", body: { status } });

/** Hard-delete a member. Backend restricts this to SUPER_ADMIN (audited). */
export const adminDeleteMember = (token, id) =>
  adminFetch(token, `/members/${encodeURIComponent(id)}`, { method: "DELETE" });

export async function adminListEventsPaged(token, { status, search, page = 1, limit = 10 } = {}) {
  const qs = { page: String(page), limit: String(limit) };
  if (status) qs.status = status;
  if (search) qs.search = search;
  const res = await fetch(`${API_BASE_URL}/api/admin/events?${new URLSearchParams(qs)}`, {
    headers: adminHeaders(token),
  });
  const body = await parseBody(res);
  if (!res.ok || body.success === false) throw toError(body, "Failed to load events");
  return { rows: body.data, meta: body.meta };
}

export const adminCreateEvent = (token, payload) =>
  adminFetch(token, "/events", { method: "POST", body: payload });

export const adminUpdateEvent = (token, id, patch) =>
  adminFetch(token, `/events/${encodeURIComponent(id)}`, { method: "PATCH", body: patch });

export const adminDeleteEvent = (token, id) =>
  adminFetch(token, `/events/${encodeURIComponent(id)}`, { method: "DELETE" });

export async function adminListEmails(token, { status, page = 1, limit = 10 } = {}) {
  const qs = { page: String(page), limit: String(limit) };
  if (status) qs.status = status;
  const res = await fetch(`${API_BASE_URL}/api/admin/email-logs?${new URLSearchParams(qs)}`, {
    headers: adminHeaders(token),
  });
  const body = await parseBody(res);
  if (!res.ok || body.success === false) throw toError(body, "Failed to load email logs");
  return { rows: body.data, meta: body.meta };
}

export const adminRetryEmail = (token, id) =>
  adminFetch(token, `/email-logs/${encodeURIComponent(id)}/retry`, { method: "POST" });

export async function adminListPayments(token, { status, page = 1, limit = 10 } = {}) {
  const qs = { page: String(page), limit: String(limit) };
  if (status) qs.status = status;
  const res = await fetch(`${API_BASE_URL}/api/admin/payments?${new URLSearchParams(qs)}`, {
    headers: adminHeaders(token),
  });
  const body = await parseBody(res);
  if (!res.ok || body.success === false) throw toError(body, "Failed to load payments");
  return { rows: body.data, meta: body.meta };
}

/** Verify a wallet trxID (e.g. manually entered transaction ID) via bKash. */
export async function adminVerifyTrx(token, trxId) {
  const res = await fetch(`${API_BASE_URL}/api/admin/payments/verify`, {
    method: "POST",
    headers: adminHeaders(token),
    body: JSON.stringify({ trxId }),
  });
  const body = await parseBody(res);
  if (!res.ok || body.success === false) throw toError(body, "Verification failed");
  return body.data.verification;
}

export async function adminListAudit(token, { entity, page = 1, limit = 20 } = {}) {
  const qs = { page: String(page), limit: String(limit) };
  if (entity) qs.entity = entity;
  const res = await fetch(`${API_BASE_URL}/api/admin/audit-logs?${new URLSearchParams(qs)}`, {
    headers: adminHeaders(token),
  });
  const body = await parseBody(res);
  if (!res.ok || body.success === false) throw toError(body, "Failed to load audit logs");
  return { rows: body.data, meta: body.meta };
}
