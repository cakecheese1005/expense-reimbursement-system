import 'dotenv/config';

function required(name) {
  const value = process.env[name];
  if (!value) throw new Error(`Missing required env var ${name}`);
  return value;
}

function positiveInteger(name, fallback, max = 365) {
  const raw = process.env[name];
  const value = raw === undefined || raw === '' ? fallback : Number(raw);
  if (!Number.isSafeInteger(value) || value < 1 || value > max) {
    throw new Error(`${name} must be a whole number between 1 and ${max}`);
  }
  return value;
}

export const config = {
  port: Number(process.env.PORT ?? 8080),
  databaseUrl: required('DATABASE_URL'),
  jwtSecret: required('JWT_SECRET'),
  jwtExpiresIn: process.env.JWT_EXPIRES_IN ?? '12h',
  corsOrigin: process.env.CORS_ORIGIN ?? 'http://localhost:5173',
  // Managed Postgres (Supabase, Render) needs SSL; local Postgres usually doesn't.
  dbSsl: process.env.DB_SSL === 'true',
  // Optional PEM CA certificate for verifying the database server.
  dbSslCa: process.env.DB_SSL_CA?.replaceAll('\\n', '\n') || undefined,
  // Goal 10: a report is "stale" after this many days in Submitted,
  // and a dismissed alert comes back after this many more days.
  staleAfterDays: positiveInteger('STALE_AFTER_DAYS', 3, 90),
  realertAfterDays: positiveInteger('REALERT_AFTER_DAYS', 2, 90),
};