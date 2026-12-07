import 'dotenv/config';

function required(name) {
  const value = process.env[name];
  if (!value) throw new Error(`Missing required env var ${name}`);
  return value;
}

export const config = {
  port: Number(process.env.PORT ?? 4000),
  databaseUrl: required('DATABASE_URL'),
  jwtSecret: required('JWT_SECRET'),
  jwtExpiresIn: process.env.JWT_EXPIRES_IN ?? '12h',
  corsOrigin: process.env.CORS_ORIGIN ?? 'http://localhost:5173',
  // Managed Postgres (Supabase, Render) needs SSL; local Postgres usually doesn't.
  dbSsl: process.env.DB_SSL === 'true',
  // Goal 10: a report is "stale" after this many days in Submitted,
  // and a dismissed alert comes back after this many more days.
  staleAfterDays: Number(process.env.STALE_AFTER_DAYS ?? 3),
  realertAfterDays: Number(process.env.REALERT_AFTER_DAYS ?? 2),
};
