'use strict';

const nodemailer = require('nodemailer');
const env = require('./env');

let transporter = null;

function getTransporter() {
  if (transporter) return transporter;
  if (!env.smtp.host || !env.smtp.user) {
    return null; // log-only mode
  }
  transporter = nodemailer.createTransport({
    host: env.smtp.host,
    port: env.smtp.port,
    secure: env.smtp.secure,
    auth: env.smtp.user ? { user: env.smtp.user, pass: env.smtp.pass } : undefined,
  });
  return transporter;
}

// Non-blocking contract: never throws for DB consistency; returns { sent, error }.
// Security: never log credentials or full email bodies — metadata only.
async function sendMail({ to, subject, text, html }) {
  const t = getTransporter();
  if (!t) {
    // eslint-disable-next-line no-console
    console.log(`[mail:log-only] to=${to} subject=${subject} (body withheld)`);
    return { sent: false, logOnly: true, error: 'SMTP not configured (log-only mode)' };
  }
  try {
    await t.sendMail({ from: env.smtp.from, to, subject, text, html });
    return { sent: true };
  } catch (err) {
    // Log only the error message — never auth objects, transport config, or bodies.
    // eslint-disable-next-line no-console
    console.error('[mail] send failed:', err && err.message ? err.message : 'unknown');
    return { sent: false, error: (err && err.message) || 'send failed' };
  }
}

module.exports = { getTransporter, sendMail };
