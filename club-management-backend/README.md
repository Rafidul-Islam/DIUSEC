# Club Management Backend

Modular, maintainable, secure backend for a Club Management Website.
Stack: **Node.js + Express + PostgreSQL** (reuses `crud-project/backend` conventions: Express + `pg` Pool + `dotenv`).

## Features

1. **Online Member Registration** — `POST /api/registrations` (public, rate-limited, idempotent).
2. **Registration Confirmation Email** — Nodemailer SMTP; outbox (`email_logs`) + retry, never rolls back DB on mail failure.
3. **Automatic Membership ID** — `CLUB-YYYY-NNNN`, backend-generated only, `membership_counters` + `FOR UPDATE` + `UNIQUE` backstop. No double IDs.
4. **Dynamic Event Notice Board** — public `GET /api/events` shows `PUBLISHED` only; drafts/archived/cancelled never leak.
5. **Admin Dashboard APIs** — members, registrations (approve/reject), events, membership status, email retry, audit logs, stats.

## Architecture

- Routes (thin) → Controllers → Services (business logic). No SQL in routes.
- One shared `pg` Pool (`src/config/db.js`); transactions via `withTransaction`.
- One error format + `ApiError`, zod validation, `requireAuth('admin'|'member')` + `requireRole`.
- Registration ≠ Membership: approving a `PENDING` registration is the **single controlled point** that creates an `ACTIVE` member + ID. Rejecting never creates a member.
- Timestamps: `timestamptz` (UTC) everywhere. Soft-delete for members/events history.

```
src/
  app.js  server.js
  config/{env,db,mail}.js
  db/{migrate,seed}.js  db/migrations/001_init.sql
  utils/{ApiError,ApiResponse,asyncHandler,jwt,password,membershipId}.js
  middleware/{auth,requireRole,validate,errorHandler,rateLimit}.js
  modules/{auth,registrations,members,events,admin,email,audit}/
  routes/index.js
tests/  openapi.yaml
```

## Quick start

```bash
cp .env.example .env   # fill DATABASE_URL + JWT secrets + SMTP
npm install
npm run migrate
npm run seed           # creates SUPER_ADMIN from env
npm run dev
```

Health: `GET /health`. API base: `/api`.

## Key endpoints

```
POST /api/auth/admin/login        POST /api/auth/member/login
POST /api/auth/member/set-password (email+institutionalId, first time)
POST /api/registrations           (Idempotency-Key header recommended)
GET  /api/registrations/:id/status?email=
GET  /api/members/me               PATCH /api/members/me   (member JWT)
GET  /api/events                   GET /api/events/:id     (PUBLISHED only)
GET  /api/admin/dashboard/stats
GET  /api/admin/registrations      PATCH /api/admin/registrations/:id/approve|reject
GET  /api/admin/members            PATCH /api/admin/members/:id/status
GET+POST /api/admin/events         PATCH+DELETE /api/admin/events/:id
GET  /api/admin/email-logs         POST /api/admin/email-logs/:id/retry
GET  /api/admin/audit-logs
```

Response envelope: `{ success:true, data }` / `{ success:false, error:{code,message,details} }`.

## Security

helmet, CORS (`FRONTEND_URL`), global + auth + registration rate limits, bcrypt(12), separate admin/member JWT secrets + audience, parameterized queries, UUID URLs, DTO whitelisting (no `password_hash` out), SMTP creds via env only.

## Email failure contract

Registration/membership DB commit happens first; mail is attempted after. On SMTP failure the row stays with `email_logs FAILED` — record is never lost. Retry: `POST /api/admin/email-logs/:id/retry`. Without SMTP config the server runs in log-only mode.

## Tests / docs

```bash
npm test        # jest: membershipId + validation + API envelope/auth guards
```

Full spec: `openapi.yaml`.

## Files changed (greenfield build)

All files under `projects/club-management-backend/` are new: `package.json`, `.env.example`, `src/**`, `tests/**`, `openapi.yaml`, this README. No existing projects were modified.
