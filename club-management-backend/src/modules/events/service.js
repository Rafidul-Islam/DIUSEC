'use strict';

const db = require('../../config/db');
const ApiError = require('../../utils/ApiError');
const audit = require('../audit/service');

const PUBLIC_COLUMNS = `id, title, description, banner_url, event_date, start_time,
  end_time, location, registration_info, status, published_at, created_at`;

function assertTimeOrder(startTime, endTime) {
  if (startTime && endTime && new Date(endTime) < new Date(startTime)) {
    throw ApiError.badRequest('endTime must be >= startTime');
  }
}

// Controlled lifecycle — drafts never leak publicly (public queries hardcode
// PUBLISHED), and terminal states can't silently resurrect:
//   DRAFT → PUBLISHED | ARCHIVED | CANCELLED
//   PUBLISHED → DRAFT (unpublish) | ARCHIVED | CANCELLED
//   CANCELLED → DRAFT (re-draft) | ARCHIVED
//   ARCHIVED → DRAFT (re-draft; re-publish via DRAFT → PUBLISHED)
const EVENT_TRANSITIONS = {
  DRAFT: ['PUBLISHED', 'ARCHIVED', 'CANCELLED'],
  PUBLISHED: ['DRAFT', 'ARCHIVED', 'CANCELLED'],
  CANCELLED: ['DRAFT', 'ARCHIVED'],
  ARCHIVED: ['DRAFT'],
};

function assertStatusTransition(from, to) {
  if (!from || !to || from === to) return;
  const allowed = EVENT_TRANSITIONS[from] || [];
  if (!allowed.includes(to)) {
    throw ApiError.unprocessable(`Invalid status transition: ${from} → ${to}`, [
      { path: 'status', message: `Cannot move from ${from} to ${to}` },
    ]);
  }
}

// Public board: ONLY PUBLISHED. Everything else -> invisible (404 on detail).
// Filters are additive: search (title/description), upcoming (event_date >=
// today), past (event_date < today), from/to (inclusive YYYY-MM-DD range).
// Dynamic: no redeploy needed — frontend always reads current rows.
async function publicList({ search, page, limit, upcoming, past, from, to }) {
  const offset = (page - 1) * limit;
  const conds = [`status = 'PUBLISHED'`];
  const params = [];
  if (search) {
    params.push(`%${search}%`);
    conds.push(`(title ILIKE $${params.length} OR description ILIKE $${params.length})`);
  }
  if (upcoming && past) {
    throw ApiError.badRequest('upcoming and past are mutually exclusive');
  }
  if (upcoming) {
    conds.push(`event_date >= CURRENT_DATE`);
  }
  if (past) {
    conds.push(`event_date < CURRENT_DATE`);
  }
  if (from) {
    params.push(from);
    conds.push(`event_date >= $${params.length}`);
  }
  if (to) {
    params.push(to);
    conds.push(`event_date <= $${params.length}`);
  }
  const where = `WHERE ${conds.join(' AND ')}`;
  // Soonest-first for upcoming; newest-first otherwise (backward compatible).
  const orderBy = upcoming
    ? 'ORDER BY event_date ASC NULLS LAST, created_at DESC'
    : 'ORDER BY event_date DESC NULLS LAST, created_at DESC';
  params.push(limit, offset);
  const rows = await db.query(
    `SELECT ${PUBLIC_COLUMNS} FROM events
     ${where}
     ${orderBy}
     LIMIT $${params.length - 1} OFFSET $${params.length}`,
    params
  );
  const countParams = params.slice(0, params.length - 2);
  const total = await db.query(
    `SELECT COUNT(*)::int AS total FROM events ${where}`,
    countParams
  );
  return { rows: rows.rows, total: total.rows[0].total, page, limit };
}

async function publicGet(id) {
  const r = await db.query(`SELECT ${PUBLIC_COLUMNS} FROM events WHERE id = $1 AND status = 'PUBLISHED'`, [id]);
  if (r.rowCount === 0) throw ApiError.notFound('Event not found');
  return r.rows[0];
}

async function adminList({ status, page = 1, limit = 20, search } = {}) {
  const offset = (page - 1) * limit;
  const conds = [];
  const params = [];
  if (status) {
    params.push(status);
    conds.push(`status = $${params.length}`);
  }
  if (search) {
    params.push(`%${search}%`);
    conds.push(`(title ILIKE $${params.length} OR description ILIKE $${params.length})`);
  }
  const where = conds.length ? `WHERE ${conds.join(' AND ')}` : '';
  params.push(limit, offset);
  const rows = await db.query(
    `SELECT * FROM events ${where} ORDER BY created_at DESC LIMIT $${params.length - 1} OFFSET $${params.length}`,
    params
  );
  const total = await db.query(
    `SELECT COUNT(*)::int AS total FROM events ${where}`,
    params.slice(0, params.length - 2)
  );
  return { rows: rows.rows, total: total.rows[0].total, page, limit };
}

async function adminCreate(data, adminId) {
  assertTimeOrder(data.startTime, data.endTime);
  const r = await db.query(
    `INSERT INTO events(title, description, banner_url, event_date, start_time, end_time,
     location, registration_info, status, published_at, created_by, updated_by)
     VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9, CASE WHEN $9='PUBLISHED' THEN NOW() ELSE NULL END, $10, $10)
     RETURNING *`,
    [
      data.title,
      data.description,
      data.bannerUrl || null,
      data.eventDate || null,
      data.startTime || null,
      data.endTime || null,
      data.location || null,
      data.registrationInfo || {},
      data.status || 'DRAFT',
      adminId,
    ]
  );
  await audit.record(db, {
    actorType: 'admin',
    actorId: adminId,
    action: 'event.create',
    entity: 'event',
    entityId: r.rows[0].id,
    newStatus: r.rows[0].status,
  });
  return r.rows[0];
}

async function adminUpdate(id, patch, adminId) {
  const current = await db.query('SELECT * FROM events WHERE id = $1', [id]);
  if (current.rowCount === 0) throw ApiError.notFound('Event not found');
  const old = current.rows[0];

  const merged = {
    title: patch.title ?? old.title,
    description: patch.description ?? old.description,
    bannerUrl: patch.bannerUrl !== undefined ? patch.bannerUrl : old.banner_url,
    eventDate: patch.eventDate !== undefined ? patch.eventDate : old.event_date,
    startTime: patch.startTime !== undefined ? patch.startTime : old.start_time,
    endTime: patch.endTime !== undefined ? patch.endTime : old.end_time,
    location: patch.location !== undefined ? patch.location : old.location,
    registrationInfo: patch.registrationInfo ?? old.registration_info,
    status: patch.status ?? old.status,
  };
  assertTimeOrder(merged.startTime, merged.endTime);
  assertStatusTransition(old.status, merged.status);

  const r = await db.query(
    `UPDATE events SET title=$1, description=$2, banner_url=$3, event_date=$4, start_time=$5,
     end_time=$6, location=$7, registration_info=$8, status=$9,
     published_at = CASE WHEN $9='PUBLISHED' AND published_at IS NULL THEN NOW() ELSE published_at END,
     updated_by=$11
     WHERE id=$10 RETURNING *`,
    [
      merged.title,
      merged.description,
      merged.bannerUrl,
      merged.eventDate,
      merged.startTime,
      merged.endTime,
      merged.location,
      merged.registrationInfo,
      merged.status,
      id,
      adminId,
    ]
  );
  if (old.status !== merged.status) {
    await audit.record(db, {
      actorType: 'admin',
      actorId: adminId,
      action: 'event.status_change',
      entity: 'event',
      entityId: id,
      oldStatus: old.status,
      newStatus: merged.status,
    });
  }
  return r.rows[0];
}

// Soft delete: ARCHIVED + deleted_at. Never hard-deletes history.
async function adminRemove(id, adminId) {
  const r = await db.query('SELECT * FROM events WHERE id = $1', [id]);
  if (r.rowCount === 0) throw ApiError.notFound('Event not found');
  const old = r.rows[0];
  const upd = await db.query(
    `UPDATE events SET status='ARCHIVED', deleted_at=NOW(), updated_by=$2 WHERE id=$1 RETURNING *`,
    [id, adminId]
  );
  await audit.record(db, {
    actorType: 'admin',
    actorId: adminId,
    action: 'event.archive',
    entity: 'event',
    entityId: id,
    oldStatus: old.status,
    newStatus: 'ARCHIVED',
  });
  return upd.rows[0];
}

module.exports = { publicList, publicGet, adminList, adminCreate, adminUpdate, adminRemove };
