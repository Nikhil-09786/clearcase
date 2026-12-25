import jwt from 'jsonwebtoken';
import { config } from '../config.js';
import { query } from '../db.js';
import { HttpError } from '../lib/errors.js';

const COOKIE = 'clearcase_session';
const HOURS = 8;
// httpOnly: page scripts can't read the token, so XSS can't steal it.
// sameSite strict: other sites can't send it, which blocks CSRF.
const options = { httpOnly: true, sameSite: 'strict', secure: config.production, path: '/' };

export function startSession(res, userId) {
  const token = jwt.sign({}, config.jwtSecret, { subject: String(userId), expiresIn: `${HOURS}h`, algorithm: 'HS256' });
  res.cookie(COOKIE, token, { ...options, maxAge: HOURS * 3_600_000 });
}
export const endSession = (res) => res.clearCookie(COOKIE, options);

export async function requireUser(req, res, next) {
  let userId;
  try {
    userId = jwt.verify(req.cookies[COOKIE], config.jwtSecret, { algorithms: ['HS256'] }).sub;
  } catch {
    throw new HttpError(401, 'Please sign in.');
  }
  // The role comes from the database, so a role change works immediately.
  const [user] = await query('SELECT id, name, email, role FROM users WHERE id = ?', [userId]);
  if (!user) throw new HttpError(401, 'Please sign in.');
  req.user = user;
  next();
}

export const requireRole = (...roles) => (req, res, next) => {
  if (!roles.includes(req.user.role)) throw new HttpError(403, 'You do not have access to this.');
  next();
};
