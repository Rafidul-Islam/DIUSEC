'use strict';

const { sendMail } = require('../../config/mail');

// Email outbox pattern: every send is recorded in email_logs first (QUEUED),
// attempted once, then marked SENT or FAILED with attempts+1.
// Failure never rolls back the registration/membership transaction — caller
// queues inside the tx, sends AFTER commit, then updates the log row.
// Retry: POST /api/admin/email-logs/:id/retry re-attempts FAILED rows.

async function queueEmail(db, { toEmail, template, registrationId = null, memberId = null }) {
  const r = await db.query(
    `INSERT INTO email_logs(to_email, template, registration_id, member_id, status, attempts)
     VALUES ($1,$2,$3,$4,'QUEUED',0) RETURNING *`,
    [toEmail, template, registrationId, memberId]
  );
  return r.rows[0];
}

async function attemptSend(db, logRow, { subject, text, html }) {
  const result = await sendMail({ to: logRow.to_email, subject, text, html });
  if (result.sent) {
    const r = await db.query(
      `UPDATE email_logs SET status='SENT', attempts=attempts+1, sent_at=NOW(), last_error=NULL
       WHERE id=$1 RETURNING *`,
      [logRow.id]
    );
    return { log: r.rows[0], sent: true };
  }
  const r = await db.query(
    `UPDATE email_logs SET status='FAILED', attempts=attempts+1, last_error=$2 WHERE id=$1 RETURNING *`,
    [logRow.id, result.error || 'send failed']
  );
  return { log: r.rows[0], sent: false, error: result.error };
}

async function retryFailed(db, logId, buildContent) {
  const r = await db.query('SELECT * FROM email_logs WHERE id=$1', [logId]);
  if (r.rowCount === 0) return null;
  const row = r.rows[0];
  if (row.status !== 'FAILED') return { log: row, skipped: true };
  const content = buildContent(row);
  return attemptSend(db, row, content);
}

module.exports = { queueEmail, attemptSend, retryFailed };
