'use strict';

const db = require('../../config/db');
const ApiError = require('../../utils/ApiError');
const { hashPassword, comparePassword } = require('../../utils/password');
const { signAccess, signRefresh, verifyToken } = require('../../utils/jwt');
const audit = require('../audit/service');

function sanitizeAdmin(row) {
  if (!row) return null;
  const { password_hash, ...rest } = row;
  return rest;
}

async function adminLogin({ email, password }) {
  const r = await db.query('SELECT * FROM admins WHERE email = $1', [email]);
  const admin = r.rows[0];
  if (!admin) throw ApiError.unauthorized('Invalid credentials');
  if (admin.status !== 'ACTIVE') throw ApiError.forbidden('Admin account is not active');
  const ok = await comparePassword(password, admin.password_hash);
  if (!ok) throw ApiError.unauthorized('Invalid credentials');
  await db.query('UPDATE admins SET last_login_at = NOW() WHERE id = $1', [admin.id]);
  const payload = { sub: admin.id, email: admin.email, role: admin.role };
  await audit.record(db, {
    actorType: 'admin',
    actorId: admin.id,
    action: 'admin.login',
    entity: 'admin',
    entityId: admin.id,
  });
  return {
    admin: sanitizeAdmin(admin),
    accessToken: signAccess(payload, 'admin'),
    refreshToken: signRefresh(payload, 'admin'),
  };
}

function sanitizeMember(row) {
  if (!row) return null;
  const { password_hash, ...rest } = row;
  return rest;
}

async function memberLogin({ email, password }) {
  const r = await db.query('SELECT * FROM members WHERE email = $1', [email]);
  const member = r.rows[0];
  if (!member) throw ApiError.unauthorized('Invalid credentials');
  if (member.status !== 'ACTIVE') throw ApiError.forbidden(`Membership is ${member.status}`);
  if (!member.password_hash) throw ApiError.forbidden('Password not set — use set-password first');
  const ok = await comparePassword(password, member.password_hash);
  if (!ok) throw ApiError.unauthorized('Invalid credentials');
  const payload = { sub: member.id, email: member.email, role: 'MEMBER' };
  return {
    member: sanitizeMember(member),
    accessToken: signAccess(payload, 'member'),
    refreshToken: signRefresh(payload, 'member'),
  };
}

async function memberSetPassword({ email, institutionalId, newPassword }) {
  const r = await db.query('SELECT * FROM members WHERE email = $1', [email]);
  const member = r.rows[0];
  if (!member) throw ApiError.notFound('No membership found for this email');
  if (member.status !== 'ACTIVE') throw ApiError.forbidden(`Membership is ${member.status}`);
  if (member.password_hash) throw ApiError.conflict('Password already set — use change-password');
  if ((member.institutional_id || '') !== institutionalId) {
    throw ApiError.forbidden('Institutional ID does not match');
  }
  const passwordHash = await hashPassword(newPassword);
  const updated = await db.query(
    'UPDATE members SET password_hash = $1 WHERE id = $2 RETURNING *',
    [passwordHash, member.id]
  );
  await audit.record(db, {
    actorType: 'member',
    actorId: member.id,
    action: 'member.set_password',
    entity: 'member',
    entityId: member.id,
  });
  return sanitizeMember(updated.rows[0]);
}

async function memberChangePassword(memberId, { oldPassword, newPassword }) {
  const r = await db.query('SELECT * FROM members WHERE id = $1', [memberId]);
  const member = r.rows[0];
  if (!member) throw ApiError.notFound('Member not found');
  const ok = await comparePassword(oldPassword, member.password_hash);
  if (!ok) throw ApiError.unauthorized('Current password is incorrect');
  const passwordHash = await hashPassword(newPassword);
  await db.query('UPDATE members SET password_hash = $1 WHERE id = $2', [passwordHash, memberId]);
  return { ok: true };
}

function refresh(audience, refreshToken) {
  let decoded;
  try {
    decoded = verifyToken(refreshToken, audience);
  } catch {
    throw ApiError.unauthorized('Invalid refresh token');
  }
  if (decoded.type !== 'refresh') throw ApiError.unauthorized('Not a refresh token');
  const payload = { sub: decoded.sub, email: decoded.email, role: decoded.role };
  return {
    accessToken: signAccess(payload, audience),
    refreshToken: signRefresh(payload, audience),
  };
}

module.exports = {
  adminLogin,
  memberLogin,
  memberSetPassword,
  memberChangePassword,
  refresh,
  sanitizeAdmin,
  sanitizeMember,
};
