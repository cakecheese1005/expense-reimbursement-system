import pg from 'pg';
import { config } from '../config.js';

// NUMERIC already comes back as a string (pg avoids float rounding); we keep
// money as strings end to end and only format in the UI.
// DATE (oid 1082) would otherwise become a JS Date at local midnight, which
// shifts by a day across timezones. Keep it as the plain 'YYYY-MM-DD' string.
pg.types.setTypeParser(1082, (v) => v);

// With DB_SSL_CA set (the provider's CA certificate, PEM text), the server's
// certificate is verified. Without it the connection is still encrypted but
// the server's identity is not checked, so set it in production.
function sslOptions() {
  if (!config.dbSsl) return undefined;
  if (config.dbSslCa) return { ca: config.dbSslCa, rejectUnauthorized: true };
  console.warn('DB_SSL is on without DB_SSL_CA: the database certificate is not verified.');
  return { rejectUnauthorized: false };
}

export const pool = new pg.Pool({
  connectionString: config.databaseUrl,
  ssl: sslOptions(),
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