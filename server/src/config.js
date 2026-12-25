import { existsSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import path from 'node:path';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const envFile = path.join(root, '.env');
if (existsSync(envFile)) process.loadEnvFile(envFile);
const env = process.env;

// Stop at startup rather than run with a weak or missing secret.
for (const key of ['JWT_SECRET', 'FILE_KEY']) {
  if (!/^[0-9a-f]{64}$/i.test(env[key] ?? '')) {
    throw new Error(`${key} must be 64 hex characters. See .env.example.`);
  }
}

export const config = {
  root,
  port: Number(env.PORT) || 4000,
  production: env.NODE_ENV === 'production',
  appUrl: (env.APP_URL || 'http://localhost:5173').replace(/\/$/, ''),
  retentionDays: Number(env.FILE_RETENTION_DAYS) || 30,
  jwtSecret: env.JWT_SECRET,
  fileKey: Buffer.from(env.FILE_KEY, 'hex'),
  storageDir: env.STORAGE_DIR || path.join(root, 'storage'),
  db: {
    host: env.DB_HOST || '127.0.0.1',
    port: Number(env.DB_PORT) || 3306,
    user: env.DB_USER || 'root',
    password: env.DB_PASSWORD || '',
    database: env.DB_NAME || 'clearcase',
  },
  smtp: env.SMTP_HOST
    ? { host: env.SMTP_HOST, port: Number(env.SMTP_PORT) || 587, auth: { user: env.SMTP_USER, pass: env.SMTP_PASS } }
    : null,
  mailFrom: env.MAIL_FROM || 'ClearCase <no-reply@example.com>',
};
