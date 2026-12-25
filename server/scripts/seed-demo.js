// Creates local demo accounts with a random password, printed once.
import { randomBytes } from 'node:crypto';
import bcrypt from 'bcryptjs';
import { config } from '../src/config.js';
import { pool, query } from '../src/db.js';

if (config.production) throw new Error('Demo accounts are not allowed in production.');
const password = process.env.DEMO_PASSWORD || randomBytes(9).toString('base64url');
const hash = await bcrypt.hash(password, 12);
const users = [
  ['Asha Demo', 'customer@example.com', 'customer'],
  ['Ravi Staff', 'staff@example.com', 'staff'],
  ['Meera Admin', 'admin@example.com', 'admin'],
];
for (const user of users) {
  await query(`INSERT INTO users (name, email, password_hash, role) VALUES (?, ?, ?, ?)
               ON DUPLICATE KEY UPDATE password_hash = VALUES(password_hash)`, [user[0], user[1], hash, user[2]]);
}
console.log(`Accounts: ${users.map((u) => u[1]).join(', ')}\nPassword for all three: ${password}`);
await pool.end();
