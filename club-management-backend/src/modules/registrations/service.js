'use strict';

const db = require('../../config/db');
const ApiError = require('../../utils/ApiError');
const { nextMembershipId, isDuplicateKeyError } = require('../../utils/membershipId');
const audit = require('../audit/service');
const emailOutbox = require('../email/service');
const templates = require('../email/templates');

function sanitizeEmail(v) {
  return String(v || '').trim().toLowerCase();
}

function sanitizeText(v) {
  if (v === null || v === undefined) return null;
  const t = String(v).trim();
  return t === '' ? null : t;
}

// Public response DTO — never expose idempotency_key, reviewed_by,
// review_note internals, or full snapshot internals beyond what the
// applicant submitted. No stack traces, no password hashes, no admin fields.
function toPublicDTO(row) {
  if (!row) return null;
  return {
    id: row.id,
    status: row.status,
    email: row.email,
    name: row.snapshot?.name || null,
    paymentStatus: row.payment_status || 'UNPAID',
    createdAt: row.created_at,
  };
}

// Create registration (public). Idempotent via idempotencyKey:
// same key -> return existing row instead of duplicating.
// Workflow: validate (route) -> check duplicates -> INSERT PENDING ->
// queue confirmation email (in-tx) -> send post-commit. Never creates a member.
async function create({ name, email, phone, address, department, institutionalId, profile }, idempotencyKey) {
  const cleanEmail = sanitizeEmail(email);
  const cleanInstitutionalId = sanitizeText(institutionalId) || '';
  const cleanName = String(name || '').trim();

  if (idempotencyKey) {
    const existing = await db.query('SELECT * FROM registrations WHERE idempotency_key = $1', [idempotencyKey]);
    if (existing.rowCount > 0) {
      return { registration: existing.rows[0], duplicate: true };
    }
  }

  // Guard: already an ACTIVE member with this email OR institutional ID ->
  // do not accept a duplicate application and never mint a second member row here.
  const activeMember = await db.query(
    `SELECT id FROM members
     WHERE status = 'ACTIVE' AND (email = $1 OR institutional_id = $2)`,
    [cleanEmail, cleanInstitutionalId]
  );
  if (activeMember.rowCount > 0) {
    throw ApiError.conflict('This applicant is already an active member');
  }

  // Guard: identical PENDING application in last 24h by email OR
  // institutional ID -> 409 (double-submit protection). Uses the
  // partial indexes from 002_registration_hardening; falls back to
  // snapshot lookup for rows predating the institutional_id column.
  const recentByColumn = await db.query(
    `SELECT id FROM registrations
     WHERE status = 'PENDING'
       AND created_at > NOW() - INTERVAL '24 hours'
       AND (email = $1 OR institutional_id = $2)
     LIMIT 1`,
    [cleanEmail, cleanInstitutionalId]
  ).catch(async (err) => {
    // Fallback if 002 migration has not been applied yet.
    if (err && err.code === '42703') {
      return db.query(
        `SELECT id FROM registrations WHERE email = $1 AND status = 'PENDING'
         AND created_at > NOW() - INTERVAL '24 hours' LIMIT 1`,
        [cleanEmail]
      );
    }
    throw err;
  });
  if (recentByColumn.rowCount > 0) {
    throw ApiError.conflict('A pending registration already exists for this applicant (24h window)');
  }
  // Legacy rows without institutional_id column set: also check snapshot.
  const recentBySnapshot = await db.query(
    `SELECT id FROM registrations
     WHERE status = 'PENDING'
       AND created_at > NOW() - INTERVAL '24 hours'
       AND snapshot ->> 'institutionalId' = $1
     LIMIT 1`,
    [cleanInstitutionalId]
  ).catch(() => ({ rowCount: 0 }));
  if (recentBySnapshot.rowCount > 0) {
    throw ApiError.conflict('A pending registration already exists for this applicant (24h window)');
  }

  const snapshot = {
    name: cleanName,
    email: cleanEmail,
    phone: sanitizeText(phone),
    address: sanitizeText(address),
    department: sanitizeText(department),
    institutionalId: cleanInstitutionalId,
    profile: profile && typeof profile === 'object' ? profile : {},
  };

  // Transaction for the registration row + email queue row (atomic).
  // status is hardcoded PENDING, member_id NULL — never taken from input.
  const { registration, emailLog } = await db.withTransaction(async (client) => {
    let r;
    try {
      r = await client.query(
        `INSERT INTO registrations(member_id, snapshot, email, institutional_id, status, idempotency_key)
         VALUES (NULL, $1, $2, $3, 'PENDING', $4) RETURNING *`,
        [snapshot, cleanEmail, cleanInstitutionalId, idempotencyKey || null]
      );
    } catch (err) {
      // Fallback for DBs without the 002 column yet.
      if (err && err.code === '42703') {
        r = await client.query(
          `INSERT INTO registrations(member_id, snapshot, email, status, idempotency_key)
           VALUES (NULL, $1, $2, 'PENDING', $3) RETURNING *`,
          [snapshot, cleanEmail, idempotencyKey || null]
        );
      } else {
        throw err;
      }
    }
    const log = await emailOutbox.queueEmail(client, {
      toEmail: cleanEmail,
      template: 'registration_received',
      registrationId: r.rows[0].id,
    });
    return { registration: r.rows[0], emailLog: log };
  });

  // Send AFTER commit — failure must not roll back the registration.
  // DB is the source of truth: registration row + QUEUED outbox row are
  // committed first; this only flips the outbox row to SENT/FAILED.
  const content = templates.registrationReceived(cleanName, { registrationId: registration.id });
  await emailOutbox.attemptSend(db, emailLog, content).catch(() => {});

  const fresh = await db.query('SELECT * FROM registrations WHERE id = $1', [registration.id]);
  return { registration: fresh.rows[0], duplicate: false };
}

// Public status lookup: requires BOTH uuid id and matching email (anti-enumeration).
async function getStatus(id, email) {
  const r = await db.query('SELECT * FROM registrations WHERE id = $1', [id]);
  if (r.rowCount === 0) throw ApiError.notFound('Registration not found');
  const row = r.rows[0];
  if (sanitizeEmail(row.email) !== sanitizeEmail(email)) throw ApiError.notFound('Registration not found');
  // Return safe subset only.
  return {
    id: row.id,
    status: row.status,
    paymentStatus: row.payment_status || 'UNPAID',
    reviewedAt: row.reviewed_at,
    createdAt: row.created_at,
  };
}

async function adminList({ status, search, page = 1, limit = 20 }) {
  const offset = (page - 1) * limit;
  const conds = [];
  const params = [];
  if (status) {
    params.push(status);
    conds.push(`r.status = $${params.length}`);
  }
  if (search) {
    params.push(`%${search}%`);
    conds.push(
      `(r.email::text ILIKE $${params.length} OR r.snapshot ->> 'name' ILIKE $${params.length} OR r.institutional_id ILIKE $${params.length})`
    );
  }
  const where = conds.length ? `WHERE ${conds.join(' AND ')}` : '';
  params.push(limit, offset);
  const rows = await db.query(
    `SELECT r.*, a.email AS reviewed_by_email FROM registrations r
     LEFT JOIN admins a ON a.id = r.reviewed_by
     ${where} ORDER BY r.created_at DESC LIMIT $${params.length - 1} OFFSET $${params.length}`,
    params
  );
  const countParams = params.slice(0, params.length - 2);
  const total = await db.query(
    `SELECT COUNT(*)::int AS total FROM registrations r ${where}`,
    countParams
  );
  return { rows: rows.rows, total: total.rows[0].total, page, limit };
}

async function adminGet(id) {
  const r = await db.query(
    `SELECT r.*, a.email AS reviewed_by_email FROM registrations r
     LEFT JOIN admins a ON a.id = r.reviewed_by WHERE r.id = $1`,
    [id]
  );
  if (r.rowCount === 0) throw ApiError.notFound('Registration not found');
  return r.rows[0];
}

// Approve = controlled point where ACTIVE membership + membershipId are created.
async function approve(registrationId, adminId, note) {
  const outcome = await db.withTransaction(async (client) => {
    const r = await client.query('SELECT * FROM registrations WHERE id = $1 FOR UPDATE', [registrationId]);
    if (r.rowCount === 0) throw ApiError.notFound('Registration not found');
    const reg = r.rows[0];
    if (reg.status !== 'PENDING') throw ApiError.conflict(`Registration is already ${reg.status}`);

    const snap = reg.snapshot || {};
    const applicantEmail = sanitizeEmail(reg.email);
    const applicantInstitutionalId = sanitizeText(reg.institutional_id || snap.institutionalId) || '';

    // Prevent accidental second membership ID for same applicant (email OR institutional ID).
    const dup = await client.query(
      `SELECT id, membership_id FROM members
       WHERE status = 'ACTIVE' AND (email = $1 OR institutional_id = $2)`,
      [applicantEmail, applicantInstitutionalId]
    );
    if (dup.rowCount > 0 && String(dup.rows[0].id) !== String(reg.member_id)) {
      throw ApiError.conflict('An active member already exists for this email');
    }

    let member;
    if (reg.member_id) {
      const m = await client.query('SELECT * FROM members WHERE id = $1 FOR UPDATE', [reg.member_id]);
      if (m.rowCount === 0) throw ApiError.notFound('Linked member not found');
      const current = m.rows[0];
      // Single atomic UPDATE: keep the stable membership_id if one exists,
      // otherwise mint exactly one via the locked counter. Never trust input.
      const membershipId = current.membership_id || (await nextMembershipId(client));
      try {
        const upd = await client.query(
          `UPDATE members SET membership_id=$1, name=$2, email=$3, phone=$4, address=$5,
           department=$6, institutional_id=$7, profile=$8, status='ACTIVE', deleted_at=NULL
           WHERE id=$9 RETURNING *`,
          [
            membershipId,
            snap.name || current.name,
            applicantEmail,
            snap.phone ?? current.phone,
            snap.address ?? current.address,
            snap.department ?? current.department,
            snap.institutionalId ?? current.institutional_id,
            snap.profile ?? current.profile,
            current.id,
          ]
        );
        member = upd.rows[0];
      } catch (err) {
        if (err && err.code === '23505') {
          throw ApiError.conflict('An active member already exists for this applicant');
        }
        throw err;
      }
    } else {
      // Fresh member: retry on the (extremely rare) membership_id race —
      // the counter lock serializes this, UNIQUE is the backstop.
      let lastCollision = null;
      for (let attempt = 0; attempt < 3; attempt += 1) {
        const membershipId = await nextMembershipId(client);
        try {
          const ins = await client.query(
            `INSERT INTO members(membership_id, name, email, phone, address, department,
             institutional_id, profile, status)
             VALUES ($1,$2,$3,$4,$5,$6,$7,$8,'ACTIVE') RETURNING *`,
            [
              membershipId,
              snap.name,
              applicantEmail,
              snap.phone || null,
              snap.address || null,
              snap.department || null,
              snap.institutionalId || null,
              snap.profile || {},
            ]
          );
          member = ins.rows[0];
          break;
        } catch (err) {
          if (isDuplicateKeyError(err, 'membership_id')) {
            lastCollision = err;
            continue; // counter already advanced — mint the next one
          }
          if (err && err.code === '23505') {
            throw ApiError.conflict('An active member already exists for this applicant');
          }
          throw err;
        }
      }
      if (!member) {
        throw lastCollision
          ? ApiError.conflict('Membership ID collision — please retry approval')
          : ApiError.conflict('Could not create member');
      }
    }

    const regUpd = await client.query(
      `UPDATE registrations SET status='APPROVED', reviewed_at=NOW(), reviewed_by=$2,
       review_note=$3, member_id=$4 WHERE id=$1 RETURNING *`,
      [registrationId, adminId, note || null, member.id]
    );

    await audit.record(client, {
      actorType: 'admin',
      actorId: adminId,
      action: 'registration.approve',
      entity: 'registration',
      entityId: registrationId,
      oldStatus: 'PENDING',
      newStatus: 'APPROVED',
      meta: { memberId: member.id, membershipId: member.membership_id },
    });

    const log = await emailOutbox.queueEmail(client, {
      toEmail: applicantEmail,
      template: 'membership_approved',
      registrationId,
      memberId: member.id,
    });
    return { registration: regUpd.rows[0], member, emailLog: log };
  });

  // Post-commit email (non-blocking for DB consistency).
  const content = templates.membershipApproved(outcome.member.name, outcome.member.membership_id);
  await emailOutbox.attemptSend(db, outcome.emailLog, content).catch(() => {});
  return { registration: outcome.registration, member: outcome.member };
}

async function reject(registrationId, adminId, note) {
  const outcome = await db.withTransaction(async (client) => {
    const r = await client.query('SELECT * FROM registrations WHERE id = $1 FOR UPDATE', [registrationId]);
    if (r.rowCount === 0) throw ApiError.notFound('Registration not found');
    const reg = r.rows[0];
    if (reg.status !== 'PENDING') throw ApiError.conflict(`Registration is already ${reg.status}`);
    // Rejecting must NOT create an active member — only flip the registration.
    const regUpd = await client.query(
      `UPDATE registrations SET status='REJECTED', reviewed_at=NOW(), reviewed_by=$2, review_note=$3
       WHERE id=$1 RETURNING *`,
      [registrationId, adminId, note || null]
    );
    await audit.record(client, {
      actorType: 'admin',
      actorId: adminId,
      action: 'registration.reject',
      entity: 'registration',
      entityId: registrationId,
      oldStatus: 'PENDING',
      newStatus: 'REJECTED',
      meta: { note: note || null },
    });
    const log = await emailOutbox.queueEmail(client, {
      toEmail: reg.email,
      template: 'membership_rejected',
      registrationId,
    });
    return { registration: regUpd.rows[0], emailLog: log };
  });

  const snap = outcome.registration.snapshot || {};
  const content = templates.membershipRejected(snap.name || 'Applicant', note);
  await emailOutbox.attemptSend(db, outcome.emailLog, content).catch(() => {});
  return { registration: outcome.registration };
}

module.exports = { create, getStatus, adminList, adminGet, approve, reject, toPublicDTO };
