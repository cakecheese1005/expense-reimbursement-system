import { ZodError } from 'zod';
import { HttpError } from '../lib/httpError.js';

// eslint-disable-next-line no-unused-vars
export function errorHandler(err, _req, res, _next) {
  if (err instanceof HttpError) {
    return res.status(err.status).json({ error: err.message, details: err.details });
  }
  if (err instanceof ZodError) {
    return res.status(400).json({
      error: 'Invalid input',
      details: err.issues.map((i) => ({ path: i.path.join('.'), message: i.message })),
    });
  }
  // Postgres constraint violations that slipped past app validation.
  if (err.code === '23505') return res.status(409).json({ error: 'Already exists' });
  if (err.code === '23514' || err.code === '23503') {
    return res.status(400).json({ error: 'Violates a database constraint', details: err.constraint });
  }
  console.error(err);
  return res.status(500).json({ error: 'Internal server error' });
}
