import { Router } from 'express';
import bcrypt from 'bcryptjs';
import { z } from 'zod';
import { query } from '../db/pool.js';
import { requireAuth, signToken } from '../middleware/auth.js';
import { conflict, unauthorized } from '../lib/httpError.js';

export const authRouter = Router();

const registerSchema = z.object({
  email: z.string().trim().email(),
  name: z.string().trim().min(1).max(100),
  password: z.string().min(8).max(200),
});

const loginSchema = z.object({
  email: z.string().trim().email(),
  password: z.string().min(1),
});

const publicUser = (u) => ({ id: Number(u.id), email: u.email, name: u.name, role: u.role });

// Self-registration always creates an employee. Approvers are granted the role
// out of band (seed / DB), so nobody can sign themselves up as an approver.
authRouter.post('/register', async (req, res, next) => {
  try {
    const body = registerSchema.parse(req.body);
    const hash = await bcrypt.hash(body.password, 10);
    const { rows } = await query(
      `INSERT INTO users (email, name, password_hash, role)
       VALUES ($1, $2, $3, 'employee')
       ON CONFLICT DO NOTHING
       RETURNING id, email, name, role`,
      [body.email, body.name, hash],
    );
    if (!rows[0]) throw conflict('An account with that email already exists');
    res.status(201).json({ token: signToken(rows[0]), user: publicUser(rows[0]) });
  } catch (err) {
    next(err);
  }
});

authRouter.post('/login', async (req, res, next) => {
  try {
    const body = loginSchema.parse(req.body);
    const { rows } = await query(
      'SELECT id, email, name, role, password_hash FROM users WHERE lower(email) = lower($1)',
      [body.email],
    );
    const user = rows[0];
    // Same message for unknown email and wrong password: don't leak which emails exist.
    if (!user || !(await bcrypt.compare(body.password, user.password_hash))) {
      throw unauthorized('Incorrect email or password');
    }
    res.json({ token: signToken(user), user: publicUser(user) });
  } catch (err) {
    next(err);
  }
});

authRouter.get('/me', requireAuth, (req, res) => res.json({ user: req.user }));
