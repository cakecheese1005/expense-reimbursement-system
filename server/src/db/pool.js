import pg from 'pg';
import { config } from '../config.js';

// NUMERIC already comes back as a string (pg avoids float rounding); we keep
// money as strings end to end and only format in the UI.
// DATE (oid 1082) would otherwise become a JS Date at local midnight, which
// shifts by a day across timezones. Keep it as the plain 'YYYY-MM-DD' string.
pg.types.setTypeParser(1082, (v) => v);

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
