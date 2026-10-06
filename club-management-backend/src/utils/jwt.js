'use strict';

const jwt = require('jsonwebtoken');
const env = require('../config/env');

function signAccess(payload, audience) {
  const secret = audience === 'admin' ? env.jwt.adminSecret : env.jwt.memberSecret;
  return jwt.sign({ ...payload, aud: audience }, secret, { expiresIn: env.jwt.accessExpiresIn });
}

function signRefresh(payload, audience) {
  const secret = audience === 'admin' ? env.jwt.adminSecret : env.jwt.memberSecret;
  return jwt.sign({ ...payload, aud: audience, type: 'refresh' }, secret, {
    expiresIn: env.jwt.refreshExpiresIn,
  });
}

function verifyToken(token, audience) {
  const secret = audience === 'admin' ? env.jwt.adminSecret : env.jwt.memberSecret;
  return jwt.verify(token, secret, { audience });
}

module.exports = { signAccess, signRefresh, verifyToken };
