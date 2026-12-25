import { createHmac, timingSafeEqual } from 'node:crypto';
import jwt from 'jsonwebtoken';
import { config } from '../config.js';
import { query } from '../db.js';
import { HttpError } from '../lib/errors.js';

const COOKIE = 'clearcase_session';
const HOURS = 8;
// httpOnly: page scripts can't read the token, so XSS can't steal it.
// sameSite strict: other sites can't send it, which blocks CSRF.
const options = { httpOnly: true, sameSite: 'strict', secure: config.production, path: '/' };

// Tied to the current password, so changing the password signs out every old session.
const stamp = (passwordHash) => createHmac('sha256', config.jwtSecret).update(passwordHash).digest('base64url');

export function startSession(res, userId, passwordHash) {
  const token = jwt.sign({ stamp: stamp(passwordHash) }, config.jwtSecret, { subject: String(userId), expiresIn: `${HOURS}h`, algorithm: 'HS256' });
  res.cookie(COOKIE, token, { ...options, maxAge: HOURS * 3_600_000 });
}
export const endSession = (res) => res.clearCookie(COOKIE, options);

export async function requireUser(req, res, next) {
  let session;
  try {
    session = jwt.verify(req.cookies[COOKIE], config.jwtSecret, { algorithms: ['HS256'] });
  } catch {
    throw new HttpError(401, 'Please sign in.');
  }
  // The role comes from the database, so a role change works immediately.
  const [user] = await query('SELECT id, name, email, role, password_hash FROM users WHERE id = ?', [session.sub]);
  const valid = user && typeof session.stamp === 'string'
    && session.stamp.length === stamp(user.password_hash).length
    && timingSafeEqual(Buffer.from(session.stamp), Buffer.from(stamp(user.password_hash)));
  if (!valid) throw new HttpError(401, 'Please sign in.');
  const { password_hash, ...safe } = user;
  req.user = safe;
  next();
}

export const requireRole = (...roles) => (req, res, next) => {
  if (!roles.includes(req.user.role)) throw new HttpError(403, 'You do not have access to this.');
  next();
};
