'use strict';

const fs = require('fs');
const path = require('path');
const { pool } = require('../config/db');

async function migrate() {
  const dir = path.join(__dirname, 'migrations');
  const files = fs.readdirSync(dir).filter((f) => f.endsWith('.sql')).sort();
  if (files.length === 0) {
    console.log('[migrate] no migration files');
    return;
  }

  await pool.query(`CREATE TABLE IF NOT EXISTS schema_migrations (
    filename TEXT PRIMARY KEY,
    applied_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
  )`);
  const done = await pool.query('SELECT filename FROM schema_migrations');
  const doneSet = new Set(done.rows.map((r) => r.filename));

  for (const file of files) {
    if (doneSet.has(file)) {
      console.log(`[migrate] skip ${file}`);
      continue;
    }
    const sql = fs.readFileSync(path.join(dir, file), 'utf8');
    console.log(`[migrate] applying ${file}...`);
    await pool.query('BEGIN');
    try {
      await pool.query(sql);
      await pool.query('INSERT INTO schema_migrations(filename) VALUES ($1)', [file]);
      await pool.query('COMMIT');
      console.log(`[migrate] applied ${file}`);
    } catch (err) {
      await pool.query('ROLLBACK');
      console.error(`[migrate] failed ${file}:`, err.message);
      throw err;
    }
  }
}

if (require.main === module) {
  migrate()
    .then(() => {
      console.log('[migrate] done');
      return pool.end();
    })
    .catch((err) => {
      console.error(err);
      process.exit(1);
    });
}

module.exports = migrate;
