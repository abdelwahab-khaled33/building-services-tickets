import { readFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { pool } from './db.js';

const client = await pool.connect();
try {
  await client.query('BEGIN');
  await client.query(`CREATE TABLE IF NOT EXISTS schema_migrations (
    name TEXT PRIMARY KEY,
    applied_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
  )`);
  const migrationName = '001_initial';
  const applied = await client.query('SELECT 1 FROM schema_migrations WHERE name = $1', [migrationName]);
  if (applied.rowCount === 0) {
    const migration = await readFile(new URL('../migrations/001_initial.sql', import.meta.url), 'utf8');
    await client.query(migration);
    await client.query('INSERT INTO schema_migrations (name) VALUES ($1)', [migrationName]);
  }
  await client.query('COMMIT');
  console.log('Database schema is ready.');
} catch (error) {
  await client.query('ROLLBACK');
  throw error;
} finally {
  client.release();
  await pool.end();
}
