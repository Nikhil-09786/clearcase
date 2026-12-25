import { Router } from 'express';
import bcrypt from 'bcryptjs';
import { rateLimit } from 'express-rate-limit';
import { z } from 'zod';
import { query } from '../db.js';
import { HttpError } from '../lib/errors.js';
import { endSession, requireUser, startSession } from '../middleware/auth.js';

export const authRouter = Router();
const limiter = rateLimit({
  windowMs: 15 * 60_000, limit: 20, standardHeaders: true, legacyHeaders: false,
  skipSuccessfulRequests: true,
  message: { error: 'Too many attempts. Try again in 15 minutes.' },
});

const email = z.string().trim().toLowerCase().max(190).pipe(z.email('Enter a valid email address.'));
// bcrypt only reads the first 72 bytes, so longer passwords are refused.
const password = z.string().min(10, 'Use at least 10 characters.')
  .refine((p) => Buffer.byteLength(p) <= 72, 'Password is too long.');
const signup = z.object({ name: z.string().trim().min(2, 'Enter your name.').max(120), email, password });
const login = z.object({ email, password: z.string().max(200) });
const publicUser = ({ id, name, email: mail, role }) => ({ id, name, email: mail, role });
const DUMMY_HASH = bcrypt.hashSync('not-a-real-password', 12);

authRouter.post('/signup', limiter, async (req, res) => {
  const data = signup.parse(req.body);
  const hash = await bcrypt.hash(data.password, 12);
  try {
    // The role is never read from the request, so nobody can sign up as staff.
    const { insertId } = await query('INSERT INTO users (name, email, password_hash) VALUES (?, ?, ?)', [data.name, data.email, hash]);
    startSession(res, insertId);
    res.status(201).json({ user: publicUser({ ...data, id: insertId, role: 'customer' }) });
  } catch (err) {
    if (err.code === 'ER_DUP_ENTRY') throw new HttpError(409, 'An account with this email already exists.');
    throw err;
  }
});

authRouter.post('/login', limiter, async (req, res) => {
  const data = login.parse(req.body);
  const [user] = await query('SELECT * FROM users WHERE email = ?', [data.email]);
  // Always compare a hash, so timing doesn't reveal which emails exist.
  const ok = await bcrypt.compare(data.password, user?.password_hash ?? DUMMY_HASH);
  if (!user || !ok) throw new HttpError(401, 'Email or password is incorrect.');
  startSession(res, user.id);
  res.json({ user: publicUser(user) });
});

authRouter.post('/logout', (req, res) => { endSession(res); res.status(204).end(); });
authRouter.get('/me', requireUser, (req, res) => res.json({ user: req.user }));
