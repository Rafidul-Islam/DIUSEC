# DIUSEC — Club Management Platform

A full-stack club management system for the **DIU Software Engineering Club**:
online member registration with approval workflow, automatic membership IDs,
confirmation emails, a dynamic event notice board, and an admin dashboard —
backed by a modular Express + PostgreSQL API and a React frontend.

```
DIUSEC/
├── club-management-backend/     # REST API (Node 22 + Express 4 + PostgreSQL 16)
├── club-management-frontend/    # Web app (React 19 + Vite + Tailwind CSS 4)
└── docs/
    └── architecture.excalidraw  # System architecture diagram (open in excalidraw.com)
```

Each package has its own README with package-level details; this file describes
the system as a whole.

---

## Features

### For applicants & members (public site)

| Feature | What it does |
|---|---|
| Online registration | Guided 6-step application form with progress tracking, inline validation, and custom interest/skill tags |
| Instant reference ID | Every submission returns a reference ID (`PENDING` status) on the success screen |
| Application tracker | Applicants check live status with reference ID + email (`/register/status`) |
| Confirmation email | Queued automatically on submission; approval/rejection emails follow review |
| bKash fee payment | Pay online after submitting (server-fixed fee); verified payment **auto-approves** instantly with membership ID |
| Dynamic notice board | Events & notices load live from the API — publishing never needs a frontend redeploy |
| Home highlights | The landing page shows the 3 latest published events, with bundled fallback offline |

### For admins (`/admin` dashboard)

| Feature | What it does |
|---|---|
| Secure login | Separate admin JWT (own secret + audience); role comes from the token, never the client |
| Overview | Live stat cards: members, pending registrations, upcoming events, failed emails + by-status breakdowns |
| Registration review | Filter/search, full application detail, approve (mints membership) or reject with reviewer note |
| Member management | Search by name/email/membership ID; full-info view; edit all fields; suspend / deactivate / reactivate; SUPER_ADMIN hard-delete (audited) |
| Event management | Create, edit, publish, unpublish, cancel, archive (soft-delete) — same service as the public board |
| Email outbox | Failed-email queue with one-click retry |
| Audit log | Who did what, to which entity, when — filterable and paginated |

---

## Core functionality & workflows

### 1. Registration lifecycle

```
Applicant ──POST /api/registrations──▶ PENDING ──confirmation email──▶ inbox
                    │ pay with bKash ──verified──▶ APPROVED + ID ──approval email──▶ inbox
Admin ──PATCH /:id/approve──▶ ACTIVE member + CLUB-YYYY-NNNN ──approval email──▶ inbox
   └─PATCH /:id/reject──▶ REJECTED (no member, no ID, record preserved; cannot pay)
```

- Validation is backend-allowlisted (zod); `membershipId`, `status`, roles and
  timestamps are never accepted from clients.
- Duplicates blocked on email **or** institutional ID: active-member check plus
  a 24h pending-application window; `Idempotency-Key` header makes retries safe.

### 2. Membership IDs

- Format `CLUB-YYYY-NNNN` (e.g. `CLUB-2026-0001`), generated **only** by the
  backend at the single controlled point: registration approval.
- Concurrency-safe: per-year counter row locked `SELECT … FOR UPDATE` inside
  the approval transaction, `UNIQUE(membership_id)` backstop, retry on
  collision. IDs are stable and never reused — even hard-delete preserves the
  audit snapshot instead of recycling the ID.

### 3. Email workflow (outbox pattern)

- Every send is first recorded in `email_logs` (`QUEUED`), attempted
  **after** the DB transaction commits, then flipped to `SENT`/`FAILED`.
- Mail failure never rolls back a registration or approval; failed rows are
  retried from the dashboard. No SMTP configured → safe log-only mode.
- Registration, approval and rejection each have their own template; the
  confirmation mail never claims approval before it happens.

### 4. Events / notice board

- Lifecycle `DRAFT → PUBLISHED → ARCHIVED` plus `CANCELLED`, with illegal
  transitions rejected (`ARCHIVED → PUBLISHED` is a 422). Delete = soft-archive.
- Public endpoints return **only** `PUBLISHED` (drafts 404 identically to
  missing), with search, upcoming/past/date-range filters and pagination.

### 5. Security model

- Separate admin/member JWT secrets and audiences; every `/api/admin/*` route
  sits behind authentication + role checks (member delete is SUPER_ADMIN-only).
- Allowlisted updates everywhere (no mass assignment), parameterized SQL only,
  `password_hash` stripped from all responses, consistent
  `{ success, data }` / `{ success: false, error }` envelopes, rate limits on
  auth + registration, helmet + CORS, secrets exclusively via environment.

---

## Tech stack

| Layer | Choice |
|---|---|
| Frontend | React 19, Vite, Tailwind CSS 4, react-router-dom 7 |
| Backend | Node.js 22, Express 4, `pg`, zod, jsonwebtoken, bcryptjs, nodemailer |
| Database | PostgreSQL 16 (`timestamptz` UTC, CITEXT emails, JSONB snapshots) |
| Delivery | Containerized (`Dockerfile` + `docker-compose.yml`; Podman-compatible) |
| Tests | Jest + Supertest — **120 backend tests, all passing** (unit, service, HTTP, full lifecycle) |

---

## Quick start

### Option A — containers

```bash
cd club-management-backend
cp .env.example .env   # fill secrets (see below)
docker compose up --build -d        # or: podman equivalents per backend README
docker compose exec api npm run migrate
docker compose exec api npm run seed

cd ../club-management-frontend
cp .env.example .env   # VITE_API_URL=http://localhost:3000
npm install && npm run dev
```

### Required backend secrets (`.env`)

| Key | How to get it |
|---|---|
| `JWT_ADMIN_SECRET` / `JWT_MEMBER_SECRET` | `node -e "console.log(require('crypto').randomBytes(64).toString('hex'))"` (run twice) |
| `DB_PASSWORD`, `DATABASE_URL` | Your Postgres credentials |
| `SUPER_ADMIN_EMAIL` / `SUPER_ADMIN_PASSWORD` | Initial admin login (change after first sign-in) |
| `SMTP_HOST/USER/PASS` | Gmail App Password (or Mailtrap/Resend); empty = log-only mail mode |

> Changing `SUPER_ADMIN_PASSWORD` in `.env` later does **not** change the live
> password (seed only inserts once) — re-hash it into the `admins` row instead.

- Frontend: http://localhost:5173 (public site + `/admin` dashboard)
- Backend: http://localhost:3000 (`/health`, `/api/*`, spec in `openapi.yaml`)

### Local bKash simulator

Set `BKASH_MOCK=true` in `club-management-backend/.env` to run the full payment
flow without bKash credentials. The API returns a local checkout URL, the
simulator page offers **Complete**, **Cancel** and **Failure** actions, and the
real callback/execute-verification/auto-approval path still runs. Mock mode is
ignored in production; set `BKASH_MOCK=false` and provide the four `BKASH_*`
credentials to use the real sandbox/live gateway.

---

## API cheat sheet

```
POST /api/registrations                     public application → 201 PENDING
GET  /api/registrations/:id/status?email=   public status check
GET  /api/events  |  GET /api/events/:id    public board (PUBLISHED only)
POST /api/auth/admin/login                  admin JWT
GET  /api/admin/dashboard/stats             live rollups
GET  /api/admin/registrations[?status&search] · PATCH /:id/approve|reject
GET|PATCH|DELETE /api/admin/members[/:id]   · PATCH /:id/status
GET|POST /api/admin/events · PATCH|DELETE /api/admin/events/:id
GET  /api/admin/email-logs[?status] · POST /api/admin/email-logs/:id/retry
GET  /api/admin/audit-logs
```

---

## Architecture diagram

Open **`docs/architecture.excalidraw`** in [excalidraw.com](https://excalidraw.com)
(File → Open) or any Excalidraw-compatible viewer. It maps the three layers —
React client, Express services, PostgreSQL + SMTP — and the four core flows
(registration, approval + ID minting, email outbox, event publication).

---

## Future improvements

### Product
1. Member self-service portal (login, profile edit, membership card download, event RSVP).
2. Bulk import of existing wing-member CSVs into the members table (one-off migration script).
3. Event registration with capacity limits and attendee lists.
4. ~~Dues/payment tracking~~ — done: bKash tokenized checkout with server-fixed fee, execute-verified auto-approval, and a TrxID verifier for manual payments. Next: Nagad support, refunds via bKash refund API.
5. Public member directory (opt-in) and alumni records.
6. Multi-club support (club-scoped IDs like `SEC-2026-0001`, per-club admins).

### Technical
1. Refresh-token rotation + reuse detection; short-lived access tokens already in place.
2. Background email worker (BullMQ + Redis) instead of request-cycle sends.
3. Add an admin password-change endpoint (currently DB-only operation).
4. Request validation for the status-lookup query (graceful 422 instead of 404 on bad input).
5. LIKE-wildcard escaping on search inputs; `pg_trgm` indexes if search volume grows.
6. Code-split the frontend bundle (currently one ~620 kB chunk).
7. CI pipeline (lint + tests + build on every PR) and container image publishing.

### Operations
1. Centralized logging/monitoring (request IDs, error alerting) and DB backups for `pgdata`.
2. Staging environment mirroring production compose.
3. Rate-limit tuning from real traffic + WAF basics.
4. Documented onboarding: one-command `make up` wrapping compose + migrate + seed.
