'use strict';

const { Pool } = require('pg');
const env = require('./env');

// Single shared pool — reuse everywhere, never create parallel pools.
const pool = new Pool(
  env.databaseUrl
    ? { connectionString: env.databaseUrl }
    : {
        user: env.db.user,
        host: env.db.host,
        database: env.db.database,
        password: env.db.password,
        port: env.db.port,
      }
);

pool.on('error', (err) => {
  // eslint-disable-next-line no-console
  console.error('[db] idle client error', err.message);
});

async function query(text, params) {
  return pool.query(text, params);
}

// Transaction helper: fn receives a client; COMMIT on success, ROLLBACK on error.
async function withTransaction(fn) {
  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    const result = await fn(client);
    await client.query('COMMIT');
    return result;
  } catch (err) {
    try {
      await client.query('ROLLBACK');
    } catch (_) {
      // ignore rollback errors
    }
    throw err;
  } finally {
    client.release();
  }
}

module.exports = { pool, query, withTransaction };
