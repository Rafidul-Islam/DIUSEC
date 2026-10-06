'use strict';

const db = require('../../config/db');
const ApiError = require('../../utils/ApiError');
const { nextMembershipId } = require('../../utils/membershipId');
const { sanitizeMember } = require('../auth/service');
const audit = require('../audit/service');

function memberDTO(row) {
  return sanitizeMember(row);
}

async function me(memberId) {
  const r = await db.query('SELECT * FROM members WHERE id = $1', [memberId]);
  if (r.rowCount === 0) throw ApiError.notFound('Member not found');
  return memberDTO(r.rows[0]);
}

async function updateMe(memberId, patch) {
  const allowed = {};
  for (const k of ['name', 'phone', 'address', 'department', 'profile']) {
    if (patch[k] !== undefined) allowed[k] = patch[k];
  }
  if (Object.keys(allowed).length === 0) throw ApiError.badRequest('Nothing to update');
  const sets = [];
  const params = [];
  for (const [k, v] of Object.entries(allowed)) {
    params.push(v);
    sets.push(`${k} = $${params.length}`);
  }
  params.push(memberId);
  const r = await db.query(
    `UPDATE members SET ${sets.join(', ')} WHERE id = $${params.length} RETURNING *`,
    params
  );
  if (r.rowCount === 0) throw ApiError.notFound('Member not found');
  return memberDTO(r.rows[0]);
}

async function adminList({ status, search, page, limit }) {
  const offset = (page - 1) * limit;
  const conds = [];
  const params = [];
  if (status) {
    params.push(status);
    conds.push(`status = $${params.length}`);
  }
  if (search) {
    params.push(`%${search}%`);
    conds.push(`(name ILIKE $${params.length} OR email::text ILIKE $${params.length} OR membership_id ILIKE $${params.length})`);
  }
  const where = conds.length ? `WHERE ${conds.join(' AND ')}` : '';
  params.push(limit, offset);
  const rows = await db.query(
    `SELECT id, membership_id, name, email, phone, address, department, institutional_id,
     profile, status, created_at, updated_at FROM members
     ${where} ORDER BY created_at DESC LIMIT $${params.length - 1} OFFSET $${params.length}`,
    params
  );
  const countParams = params.slice(0, params.length - 2);
  const total = await db.query(`SELECT COUNT(*)::int AS total FROM members ${where}`, countParams);
  return { rows: rows.rows, total: total.rows[0].total, page, limit };
}

async function adminGet(id) {
  const r = await db.query(
    `SELECT id, membership_id, name, email, phone, address, department, institutional_id,
     profile, status, created_at, updated_at FROM members WHERE id = $1`,
    [id]
  );
  if (r.rowCount === 0) throw ApiError.notFound('Member not found');
  return r.rows[0];
}

// Full-access admin update. ADMIN/MODERATOR may edit contact fields plus
// email and institutional_id. membership_id is SUPER_ADMIN-only: IDs must stay
// stable and backend-generated, so manual correction is a protected operation
// (format-validated, uniqueness-checked, audited with old/new values).
// status flows through adminUpdateStatus, password_hash is never editable here.
const ADMIN_UPDATABLE_FIELDS = ['name', 'phone', 'address', 'department', 'profile', 'email', 'institutional_id'];
const MEMBERSHIP_ID_RE = /^CLUB-\d{4}-\d{4,}$/;

async function adminUpdate(id, patch, adminId, options = {}) {
  const { isSuperAdmin = false } = options;
  const allowed = {};
  for (const k of ADMIN_UPDATABLE_FIELDS) {
    if (patch[k] !== undefined) allowed[k] = patch[k];
  }
  if (patch.membership_id !== undefined) {
    if (!isSuperAdmin) throw ApiError.forbidden('Only SUPER_ADMIN may edit membership IDs');
    const v = String(patch.membership_id || '').trim().toUpperCase();
    if (!MEMBERSHIP_ID_RE.test(v)) {
      throw ApiError.unprocessable('Invalid membership ID format', [
        { path: 'membership_id', message: 'Expected format like CLUB-2026-0001' },
      ]);
    }
    allowed.membership_id = v;
  }
  if (allowed.email !== undefined && allowed.email !== null) {
    allowed.email = String(allowed.email).trim().toLowerCase();
  }
  if (allowed.institutional_id !== undefined && allowed.institutional_id !== null) {
    allowed.institutional_id = String(allowed.institutional_id).trim();
  }
  if (Object.keys(allowed).length === 0) throw ApiError.badRequest('Nothing to update');
  const cur = await db.query(
    `SELECT id, membership_id, name, email, phone, address, department, institutional_id,
      profile, status FROM members WHERE id = $1`,
    [id]
  );
  if (cur.rowCount === 0) throw ApiError.notFound('Member not found');
  const before = cur.rows[0];
  const sets = [];
  const params = [];
  for (const [k, v] of Object.entries(allowed)) {
    params.push(v);
    sets.push(`${k} = $${params.length}`);
  }
  params.push(id);
  let r;
  try {
    r = await db.query(
      `UPDATE members SET ${sets.join(', ')} WHERE id = $${params.length} RETURNING
       id, membership_id, name, email, phone, address, department, institutional_id,
       profile, status, created_at, updated_at`,
      params
    );
  } catch (err) {
    if (err && err.code === '23505') {
      throw ApiError.conflict('Another member already uses this email or membership ID');
    }
    throw err;
  }
  if (r.rowCount === 0) throw ApiError.notFound('Member not found');
  const identityKeys = ['email', 'institutional_id', 'membership_id'];
  const changed = {};
  for (const k of identityKeys) {
    if (allowed[k] !== undefined && allowed[k] !== before[k]) {
      changed[k] = { old: before[k], new: allowed[k] };
    }
  }
  await audit.record(db, {
    actorType: 'admin',
    actorId: adminId,
    action: 'member.update',
    entity: 'member',
    entityId: id,
    meta: { fields: Object.keys(allowed), ...(Object.keys(changed).length ? { changed } : {}) },
  });
  return r.rows[0];
}

// Hard delete — SUPER_ADMIN only (enforced at the route). Deliberately NOT the
// normal path: deactivation via status preserves history, audit integrity and
// the stable/non-reusable membership-ID guarantee (deleting an ACTIVE member
// and re-registering would mint a second ID for the same person).
// Linked registrations are preserved (member_id SET NULL by FK); the audit
// entry keeps the deleted member's identifying snapshot.
async function adminDelete(id, adminId) {
  const doomed = await db.withTransaction(async (client) => {
    const r = await client.query(
      'SELECT id, membership_id, name, email, status FROM members WHERE id = $1 FOR UPDATE',
      [id]
    );
    if (r.rowCount === 0) throw ApiError.notFound('Member not found');
    const target = r.rows[0];
    await client.query('DELETE FROM members WHERE id = $1', [id]);
    await audit.record(client, {
      actorType: 'admin',
      actorId: adminId,
      action: 'member.delete',
      entity: 'member',
      entityId: id,
      oldStatus: target.status,
      newStatus: null,
      meta: { membershipId: target.membership_id, email: target.email, name: target.name },
    });
    return target;
  });
  return {
    id: doomed.id,
    membership_id: doomed.membership_id,
    name: doomed.name,
    email: doomed.email,
    status: doomed.status,
  };
}
// Status change is audited; never mints a second membership ID.
// If a PENDING row without ID is activated, assign one (single generation point).
async function adminUpdateStatus(id, newStatus, adminId) {
  const result = await db.withTransaction(async (client) => {
    const r = await client.query('SELECT * FROM members WHERE id = $1 FOR UPDATE', [id]);
    if (r.rowCount === 0) throw ApiError.notFound('Member not found');
    const member = r.rows[0];
    const oldStatus = member.status;
    if (oldStatus === newStatus) return { member, unchanged: true };

    let membershipId = member.membership_id;
    if (newStatus === 'ACTIVE' && !membershipId) {
      membershipId = await nextMembershipId(client);
    }
    let upd;
    try {
      upd = await client.query(
        `UPDATE members SET membership_id = $1, status = $2,
          deleted_at = CASE WHEN $2 = 'INACTIVE' THEN NOW() ELSE NULL END
         WHERE id = $3 RETURNING *`,
        [membershipId, newStatus, id]
      );
    } catch (err) {
      if (err && err.code === '23505') {
        throw ApiError.conflict('An active member already exists for this applicant');
      }
      throw err;
    }
    await audit.record(client, {
      actorType: 'admin',
      actorId: adminId,
      action: 'member.status_change',
      entity: 'member',
      entityId: id,
      oldStatus,
      newStatus,
      meta: { membershipId: upd.rows[0].membership_id },
    });
    return { member: upd.rows[0], oldStatus, unchanged: false };
  });
  return memberDTO(result.member);
}

module.exports = { me, updateMe, adminList, adminGet, adminUpdate, adminUpdateStatus, adminDelete };
