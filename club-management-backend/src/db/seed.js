'use strict';

require('dotenv').config();
const { query, pool } = require('../config/db');
const env = require('../config/env');
const { hashPassword } = require('../utils/password');

async function seed() {
  const { name, email, password } = env.superAdmin;
  const existing = await query('SELECT id FROM admins WHERE email = $1', [email]);
  if (existing.rowCount > 0) {
    console.log(`[seed] super admin ${email} already exists`);
    return;
  }
  const passwordHash = await hashPassword(password);
  await query(
    `INSERT INTO admins(name, email, password_hash, role, status)
     VALUES ($1, $2, $3, 'SUPER_ADMIN', 'ACTIVE')`,
    [name, email, passwordHash]
  );
  console.log(`[seed] super admin created: ${email}`);
  console.log('[seed] Change SUPER_ADMIN_PASSWORD immediately after first login.');
}

if (require.main === module) {
  seed()
    .then(() => pool.end())
    .catch((err) => {
      console.error(err);
      process.exit(1);
    });
}

module.exports = seed;
