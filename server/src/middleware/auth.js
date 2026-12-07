import jwt from 'jsonwebtoken';
import { config } from '../config.js';
import { query } from '../db/pool.js';
import { forbidden, unauthorized } from '../lib/httpError.js';

export function signToken(user) {
  return jwt.sign({ sub: String(user.id) }, config.jwtSecret, { expiresIn: config.jwtExpiresIn });
}

/**
 * Verifies the bearer token, then loads the user fresh from the DB.
 * The token only carries the user id: role is read from the DB on every
 * request so a role change takes effect immediately, not at token expiry.
 */
export async function requireAuth(req, _res, next) {
  try {
    const header = req.get('authorization') ?? '';
    const [scheme, token] = header.split(' ');
    if (scheme !== 'Bearer' || !token) throw unauthorized();

    let payload;
    try {
      payload = jwt.verify(token, config.jwtSecret);
    } catch {
      throw unauthorized('Session expired or invalid');
    }

    const { rows } = await query('SELECT id, email, name, role FROM users WHERE id = $1', [payload.sub]);
    if (!rows[0]) throw unauthorized();
    req.user = { ...rows[0], id: Number(rows[0].id) };
    next();
  } catch (err) {
    next(err);
  }
}

export function requireRole(role) {
  return (req, _res, next) => {
    if (req.user?.role !== role) return next(forbidden(`Requires the ${role} role`));
    next();
  };
}
