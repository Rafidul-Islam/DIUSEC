'use strict';

// Single audit writer reused by all admin/member actions.
// Pass a pg client (inside transaction) or the shared pool.
async function record(db, { actorType, actorId = null, action, entity, entityId = null, oldStatus = null, newStatus = null, meta = {} }) {
  await db.query(
    `INSERT INTO audit_logs(actor_type, actor_id, action, entity, entity_id, old_status, new_status, meta)
     VALUES ($1,$2,$3,$4,$5,$6,$7,$8)`,
    [actorType, actorId, action, entity, entityId, oldStatus, newStatus, meta]
  );
}

async function list(db, { entity, limit = 50, offset = 0 } = {}) {
  const params = [];
  let where = '';
  if (entity) {
    params.push(entity);
    where = `WHERE entity = $${params.length}`;
  }
  params.push(limit, offset);
  const rows = await db.query(
    `SELECT * FROM audit_logs ${where} ORDER BY created_at DESC LIMIT $${params.length - 1} OFFSET $${params.length}`,
    params
  );
  const count = await db.query(`SELECT COUNT(*)::int AS total FROM audit_logs ${where}`, params.slice(0, entity ? 1 : 0));
  return { rows: rows.rows, total: count.rows[0].total };
}

module.exports = { record, list };
