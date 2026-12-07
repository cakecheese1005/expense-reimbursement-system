import pg from 'pg';
import { config } from '../config.js';

// Return NUMERIC as string by default (pg does this to avoid float rounding).
// We keep money as strings end to end and only format in the UI.
export const pool = new pg.Pool({
  connectionString: config.databaseUrl,
  ssl: config.dbSsl ? { rejectUnauthorized: false } : undefined,
});

export function query(text, params) {
  return pool.query(text, params);
}

/**
 * Run fn inside a transaction. fn receives a client; use client.query for
 * every statement that must commit or roll back together.
 */
export async function withTransaction(fn) {
  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    const result = await fn(client);
    await client.query('COMMIT');
    return result;
  } catch (err) {
    await client.query('ROLLBACK');
    throw err;
  } finally {
    client.release();
  }
}
