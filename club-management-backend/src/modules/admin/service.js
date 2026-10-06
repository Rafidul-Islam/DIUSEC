'use strict';

const db = require('../../config/db');
const ApiError = require('../../utils/ApiError');
const registrations = require('../registrations/service');
const members = require('../members/service');
const events = require('../events/service');
const audit = require('../audit/service');
const emailOutbox = require('../email/service');
const payments = require('../payments/service');
const templates = require('../email/templates');

async function dashboardStats() {
  const [m, r, e, mail, upcoming] = await Promise.all([
    db.query(`SELECT status, COUNT(*)::int AS n FROM members GROUP BY status`),
    db.query(`SELECT status, COUNT(*)::int AS n FROM registrations GROUP BY status`),
    db.query(`SELECT status, COUNT(*)::int AS n FROM events GROUP BY status`),
    db.query(`SELECT status, COUNT(*)::int AS n FROM email_logs GROUP BY status`),
    db.query(
      `SELECT COUNT(*)::int AS n FROM events
       WHERE status = 'PUBLISHED' AND event_date >= CURRENT_DATE`
    ),
  ]);
  const toMap = (rows) => Object.fromEntries(rows.map((x) => [x.status, x.n]));
  const sum = (rows) => rows.reduce((acc, x) => acc + x.n, 0);
  const members = toMap(m.rows);
  const registrations = toMap(r.rows);
  const events = toMap(e.rows);
  return {
    // By-status maps (original shape — backward compatible).
    members,
    registrations,
    events,
    emails: toMap(mail.rows),
    // Dashboard-friendly rollups, computed live from the DB.
    totals: {
      members: sum(m.rows),
      registrations: sum(r.rows),
      events: sum(e.rows),
    },
    upcomingEvents: upcoming.rows[0]?.n ?? 0,
  };
}

async function retryEmail(logId) {
  const r = await db.query('SELECT * FROM email_logs WHERE id = $1', [logId]);
  if (r.rowCount === 0) throw ApiError.notFound('Email log not found');
  const row = r.rows[0];
  if (row.status !== 'FAILED') return { log: row, skipped: true };

  const build = (logRow) => {
    if (logRow.template === 'registration_received') {
      return templates.registrationReceived('Member', { registrationId: logRow.registration_id });
    }
    if (logRow.template === 'membership_approved') {
      return { subject: 'Membership approved', text: 'Your membership is ACTIVE. Contact admin for your ID.' };
    }
    return { subject: 'Club update', text: 'Please contact the club admin for details.' };
  };

  // Prefer rich content when we can resolve the linked rows.
  let content = build(row);
  try {
    if (row.template === 'registration_received' && row.registration_id) {
      const reg = await registrations.adminGet(row.registration_id);
      content = templates.registrationReceived(reg.snapshot?.name || 'Member', {
        registrationId: row.registration_id,
      });
    } else if (row.template === 'membership_approved' && row.member_id) {
      const m = await members.adminGet(row.member_id);
      content = templates.membershipApproved(m.name, m.membership_id);
    } else if (row.template === 'membership_rejected' && row.registration_id) {
      const reg = await registrations.adminGet(row.registration_id);
      content = templates.membershipRejected(reg.snapshot?.name || 'Applicant', reg.review_note);
    }
  } catch (_) {
    // fall back to generic content
  }

  const result = await emailOutbox.retryFailed(db, logId, () => content);
  return result;
}

module.exports = {
  dashboardStats,
  retryEmail,
  registrations,
  members,
  events,
  payments,
  audit,
};
