'use strict';

// Membership ID: CLUB-YYYY-NNNN (sequential per year, zero-padded to ≥4).
// Convention note: the project standard is padStart(4) with open-ended growth,
// so seq 1 → CLUB-2026-0001 and seq 1000001 → CLUB-2026-1000001. The prompt's
// CLUB-2026-000001 example also validates against the DB CHECK
// (^CLUB-[0-9]{4}-[0-9]{4,}$) and parse() below, but we keep padStart(4) for
// backward compatibility with existing rows — never restyle issued IDs.
//
// Safety: generation is DB-guarded by membership_counters(year) locked with
// SELECT ... FOR UPDATE inside the approval transaction, plus a
// UNIQUE(membership_id) backstop. Never "find latest + 1" outside a lock.
// Counter rows persist across restarts, so IDs are stable and non-reusable.
function formatMembershipId(year, seq) {
  return `CLUB-${year}-${String(seq).padStart(4, '0')}`;
}

function parseMembershipId(value) {
  const m = /^CLUB-(\d{4})-(\d{4,})$/.exec(String(value || '').trim().toUpperCase());
  if (!m) return null;
  return { year: parseInt(m[1], 10), seq: parseInt(m[2], 10) };
}

function isDuplicateKeyError(err, constraint) {
  if (!err || err.code !== '23505') return false;
  if (!constraint) return true;
  const hay = `${err.constraint || ''} ${err.detail || ''} ${err.message || ''}`;
  return hay.includes(constraint);
}

// Called inside a transaction with `client`. Never call outside one.
// First creation: the INSERT ... ON CONFLICT DO NOTHING creates the year's
// counter row, so SELECT always finds exactly one row to lock.
async function nextMembershipId(client) {
  const year = new Date().getUTCFullYear();
  await client.query(
    `INSERT INTO membership_counters(year, last_seq) VALUES ($1, 0)
     ON CONFLICT (year) DO NOTHING`,
    [year]
  );
  const r = await client.query(
    `SELECT last_seq FROM membership_counters WHERE year = $1 FOR UPDATE`,
    [year]
  );
  const next = (r.rows[0]?.last_seq || 0) + 1;
  await client.query(`UPDATE membership_counters SET last_seq = $1 WHERE year = $2`, [next, year]);
  return formatMembershipId(year, next);
}

module.exports = { formatMembershipId, parseMembershipId, nextMembershipId, isDuplicateKeyError };
