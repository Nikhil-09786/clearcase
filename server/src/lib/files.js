import { createCipheriv, createDecipheriv, randomBytes, randomUUID } from 'node:crypto';
import { mkdir, readFile, rm, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { config } from '../config.js';

const pathFor = (key) => path.join(config.storageDir, key);

// Look at the first bytes, because a file name or browser-sent type can lie.
export function detectType(buf) {
  if (buf.subarray(0, 5).toString('latin1') === '%PDF-') return 'application/pdf';
  if (buf.subarray(0, 3).equals(Buffer.from([0xff, 0xd8, 0xff]))) return 'image/jpeg';
  if (buf.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]))) return 'image/png';
  return null;
}

// AES-256-GCM hides the content and also detects tampering.
// Stored layout: 12-byte IV, 16-byte tag, encrypted bytes.
export async function saveEncrypted(buf) {
  const key = randomUUID();
  const iv = randomBytes(12);
  const cipher = createCipheriv('aes-256-gcm', config.fileKey, iv);
  cipher.setAAD(Buffer.from(key)); // ties the content to this storage key
  const body = Buffer.concat([cipher.update(buf), cipher.final()]);
  await mkdir(config.storageDir, { recursive: true });
  await writeFile(pathFor(key), Buffer.concat([iv, cipher.getAuthTag(), body]), { mode: 0o600 });
  return key;
}

export async function readEncrypted(key) {
  const raw = await readFile(pathFor(key));
  const decipher = createDecipheriv('aes-256-gcm', config.fileKey, raw.subarray(0, 12), { authTagLength: 16 });
  decipher.setAAD(Buffer.from(key));
  decipher.setAuthTag(raw.subarray(12, 28));
  return Buffer.concat([decipher.update(raw.subarray(28)), decipher.final()]);
}

export const removeFile = (key) => rm(pathFor(key), { force: true });
