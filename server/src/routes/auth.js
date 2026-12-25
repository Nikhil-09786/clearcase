import { createHash, randomBytes } from 'node:crypto';
import { Router } from 'express';
import bcrypt from 'bcryptjs';
import { rateLimit } from 'express-rate-limit';
import { z } from 'zod';
import { config } from '../config.js';
import { query, transaction } from '../db.js';
import { HttpError } from '../lib/errors.js';
import { sendMail } from '../lib/mailer.js';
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
    startSession(res, insertId, hash);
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
  startSession(res, user.id, user.password_hash);
  res.json({ user: publicUser(user) });
});

const resetLimiter = rateLimit({
  windowMs: 15 * 60_000, limit: 5, standardHeaders: true, legacyHeaders: false,
  message: { error: 'Too many reset requests. Try again in 15 minutes.' },
});
const hashToken = (token) => createHash('sha256').update(token).digest('hex');

async function sendResetLink(address) {
  const [user] = await query('SELECT id FROM users WHERE email = ?', [address]);
  if (!user) return;
  const token = randomBytes(32).toString('base64url');
  await transaction(async (conn) => {
    await query('DELETE FROM password_resets WHERE user_id = ?', [user.id], conn);
    await query('INSERT INTO password_resets (token_hash, user_id, expires_at) VALUES (?, ?, UTC_TIMESTAMP() + INTERVAL 30 MINUTE)', [hashToken(token), user.id], conn);
  });
  // The part after # is never sent to a server, so the token stays out of access logs.
  await sendMail(address, 'Reset your ClearCase password',
    `Open this link within 30 minutes to choose a new password:\n${config.appUrl}/reset#${token}\n\nIf you didn't ask for this, ignore this email.`);
}

authRouter.post('/forgot', resetLimiter, (req, res) => {
  const data = z.object({ email }).parse(req.body);
  // Same reply either way, sent before the lookup, so it doesn't reveal who has an account.
  res.status(202).json({ ok: true });
  sendResetLink(data.email).catch((err) => console.error('Reset link failed:', err.message));
});

authRouter.post('/reset', limiter, async (req, res) => {
  const data = z.object({ token: z.string().min(1).max(100), password }).parse(req.body);
  const hash = await bcrypt.hash(data.password, 12);
  await transaction(async (conn) => {
    const [row] = await query('SELECT user_id FROM password_resets WHERE token_hash = ? AND expires_at > UTC_TIMESTAMP() FOR UPDATE', [hashToken(data.token)], conn);
    if (!row) throw new HttpError(400, 'This link has expired or was already used. Ask for a new one.');
    await query('UPDATE users SET password_hash = ? WHERE id = ?', [hash, row.user_id], conn);
    await query('DELETE FROM password_resets WHERE user_id = ?', [row.user_id], conn);
  });
  res.status(204).end();
});

authRouter.post('/logout', (req, res) => { endSession(res); res.status(204).end(); });
authRouter.get('/me', requireUser, (req, res) => res.json({ user: req.user }));
