'use strict';

require('dotenv').config();

function required(name, fallback) {
  const v = process.env[name] ?? fallback;
  if (v === undefined || v === '') {
    throw new Error(`Missing required env var ${name} (see .env.example)`);
  }
  return v;
}

const env = {
  port: parseInt(process.env.PORT || '3000', 10),
  nodeEnv: process.env.NODE_ENV || 'development',
  frontendUrl: (process.env.FRONTEND_URL || 'http://localhost:5173').split(',').map((s) => s.trim()),
  databaseUrl: process.env.DATABASE_URL,
  db: {
    user: process.env.DB_USER,
    host: process.env.DB_HOST,
    database: process.env.DB_NAME,
    password: process.env.DB_PASSWORD,
    port: process.env.DB_PORT ? parseInt(process.env.DB_PORT, 10) : 5432,
  },
  jwt: {
    adminSecret: process.env.JWT_ADMIN_SECRET || 'dev_admin_secret_change_me',
    memberSecret: process.env.JWT_MEMBER_SECRET || 'dev_member_secret_change_me',
    accessExpiresIn: process.env.JWT_ACCESS_EXPIRES_IN || '15m',
    refreshExpiresIn: process.env.JWT_REFRESH_EXPIRES_IN || '7d',
  },
  bcryptRounds: parseInt(process.env.BCRYPT_ROUNDS || '12', 10),
  smtp: {
    host: process.env.SMTP_HOST,
    port: process.env.SMTP_PORT ? parseInt(process.env.SMTP_PORT, 10) : 587,
    secure: String(process.env.SMTP_SECURE || 'false') === 'true',
    user: process.env.SMTP_USER,
    pass: process.env.SMTP_PASS,
    from: process.env.MAIL_FROM || 'Club <no-reply@example.com>',
  },
  club: {
    name: process.env.CLUB_NAME || 'Club',
    contactEmail: process.env.CLUB_CONTACT_EMAIL || '',
  },
  payments: {
    // bKash tokenized checkout (sandbox default; switch base for live).
    // Credentials come from the bKash merchant panel — never commit them.
    baseUrl: process.env.BKASH_BASE_URL || 'https://tokenized.sandbox.bka.sh/v1.2.0-beta/tokenized/checkout',
    appKey: process.env.BKASH_APP_KEY,
    appSecret: process.env.BKASH_APP_SECRET,
    username: process.env.BKASH_USERNAME,
    password: process.env.BKASH_PASSWORD,
    // Single source of truth for the fee. The amount is NEVER taken from clients.
    feeBdt: process.env.MEMBERSHIP_FEE_BDT || '200.00',
    // Public base URL of THIS api, used to build the bKash callbackURL.
    publicApiUrl: process.env.PUBLIC_API_URL || 'http://localhost:3000',
  },
  superAdmin: {
    name: process.env.SUPER_ADMIN_NAME || 'Super Admin',
    email: process.env.SUPER_ADMIN_EMAIL || 'admin@example.com',
    password: process.env.SUPER_ADMIN_PASSWORD || 'ChangeMe123!',
  },
};

module.exports = env;
