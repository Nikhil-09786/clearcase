// Runs the real API against a separate database, which is dropped and rebuilt each time.
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { randomBytes } from 'node:crypto';
import { mkdtemp, readFile, readdir, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import test, { after, before } from 'node:test';

process.env.NODE_ENV = 'test';
process.env.DB_NAME = 'clearcase_test';
process.env.JWT_SECRET = randomBytes(32).toString('hex');
process.env.FILE_KEY = randomBytes(32).toString('hex');
process.env.SMTP_HOST = '';
process.env.STORAGE_DIR = await mkdtemp(path.join(tmpdir(), 'clearcase-'));

const mysql = (await import('mysql2/promise')).default;
const { config } = await import('../src/config.js');
const { addDays, today } = await import('../src/lib/dates.js');
let base, server, pool, query, sendRiskAlerts;
const PASSWORD = 'correct horse battery';
const PDF = Buffer.from('%PDF-1.4\nSECRET-CONTENT');

class Client {
  async call(method, url, body) {
    const form = body instanceof FormData;
    const res = await fetch(base + url, {
      method, body: form ? body : body && JSON.stringify(body),
      headers: { ...(this.cookie && { cookie: this.cookie }), ...(!form && body && { 'content-type': 'application/json' }) },
    });
    const set = res.headers.getSetCookie()[0];
    if (set) { this.cookie = set.split(';')[0]; this.rawCookie = set; }
    const type = res.headers.get('content-type') ?? '';
    return { status: res.status, headers: res.headers, body: type.includes('json') ? await res.json() : Buffer.from(await res.arrayBuffer()) };
  }
  upload(caseId, fields, file = PDF) {
    const form = new FormData();
    for (const [k, v] of Object.entries(fields)) form.set(k, v);
    form.set('file', new Blob([file]), 'scan.pdf');
    return this.call('POST', `/cases/${caseId}/documents`, form);
  }
}
const [asha, other, staff, staff2, admin] = Array.from({ length: 5 }, () => new Client());

before(async () => {
  const { database, ...conn } = config.db;
  const db = await mysql.createConnection(conn);
  await db.query('DROP DATABASE IF EXISTS ??', [database]);
  await db.end();
  execFileSync(process.execPath, ['scripts/setup-db.js'], { cwd: config.root });
  ({ pool, query } = await import('../src/db.js'));
  ({ sendRiskAlerts } = await import('../src/lib/riskAlerts.js'));
  const { app } = await import('../src/app.js');
  server = app.listen(0);
  await new Promise((r) => server.once('listening', r));
  base = `http://127.0.0.1:${server.address().port}/api`;
  const people = [[asha, 'asha'], [other, 'other'], [staff, 'staff'], [staff2, 'staff2'], [admin, 'admin']];
  for (const [client, name] of people) {
    const res = await client.call('POST', '/auth/signup', { name, email: `${name}@example.com`, password: PASSWORD, role: 'admin' });
    assert.equal(res.status, 201);
    assert.equal(res.body.user.role, 'customer'); // the role in the request is ignored
  }
  await query("UPDATE users SET role = 'staff' WHERE name LIKE 'staff%'");
  await query("UPDATE users SET role = 'admin' WHERE name = 'admin'");
});
after(async () => {
  server?.close();
  await pool?.end();
  await rm(process.env.STORAGE_DIR, { recursive: true, force: true });
});

const createCase = async (client, extra = {}) => {
  const res = await client.call('POST', '/cases', { service_id: 1, applicant_name: 'Asha Rao', country: 'ES', deadline: addDays(today(), 60), ...extra });
  assert.equal(res.status, 201);
  return res.body.id;
};
const good = { name_on_doc: 'ASHA RAO', issue_date: addDays(today(), -5), expiry_date: addDays(today(), 900) };
const uploadAll = async (id) => {
  for (const doc_type of ['passport', 'fingerprint_card', 'request_form']) assert.equal((await asha.upload(id, { ...good, doc_type })).status, 201);
};

test('login, cookie flags, logout', async () => {
  const c = new Client();
  assert.equal((await c.call('GET', '/auth/me')).status, 401);
  assert.equal((await c.call('POST', '/auth/login', { email: 'asha@example.com', password: 'wrong' })).status, 401);
  assert.equal((await c.call('POST', '/auth/login', { email: 'ASHA@example.com', password: PASSWORD })).status, 200);
  assert.match(c.rawCookie, /HttpOnly/);
  assert.match(c.rawCookie, /SameSite=Strict/);
  assert.equal((await c.call('GET', '/auth/me')).status, 200);
  assert.equal((await c.call('POST', '/auth/signup', { name: 'Asha', email: 'asha@example.com', password: PASSWORD })).status, 409);
  await c.call('POST', '/auth/logout');
  assert.equal((await c.call('GET', '/auth/me')).status, 401);
});

test('customers cannot see or change each other\'s cases', async () => {
  const id = await createCase(asha);
  const doc = await asha.upload(id, { ...good, doc_type: 'passport' });
  assert.equal((await other.call('GET', `/cases/${id}`)).status, 404);
  assert.equal((await other.call('GET', `/documents/${doc.body.id}/file`)).status, 404);
  assert.equal((await other.upload(id, { ...good, doc_type: 'passport' })).status, 404);
  assert.equal((await other.call('POST', `/cases/${id}/check`)).status, 404);
  assert.equal((await other.call('GET', '/cases')).body.cases.length, 0);
  assert.equal((await asha.call('POST', `/cases/${id}/status`, { status: 'ready' })).status, 403);
});

test('full journey: fix, review, submit, complete', async () => {
  const id = await createCase(asha);
  let res = await asha.call('POST', `/cases/${id}/check`);
  assert.equal(res.body.status, 'needs_fix');
  assert.equal(res.body.problems.length, 3);

  await uploadAll(id);
  await asha.upload(id, { ...good, doc_type: 'passport', expiry_date: addDays(today(), -1) });
  assert.equal((await asha.call('POST', `/cases/${id}/check`)).body.status, 'needs_fix');
  await asha.upload(id, { ...good, doc_type: 'passport' });
  assert.equal((await asha.call('POST', `/cases/${id}/check`)).body.status, 'checking');
  assert.equal((await asha.upload(id, { ...good, doc_type: 'passport' })).status, 409); // locked in review

  const docId = (await asha.call('GET', `/cases/${id}`)).body.documents[0].id;
  assert.equal((await staff.call('GET', `/documents/${docId}/file`)).status, 403);
  assert.deepEqual((await staff.call('GET', `/cases/${id}`)).body.documents, []);
  assert.equal((await staff.call('POST', `/cases/${id}/status`, { status: 'ready' })).status, 403);
  const claims = await Promise.all([staff, staff2].map((s) => s.call('POST', `/cases/${id}/claim`)));
  assert.deepEqual(claims.map((c) => c.status).sort(), [204, 409]); // only one wins
  const [owner, loser] = claims[0].status === 204 ? [staff, staff2] : [staff2, staff];
  assert.equal((await loser.call('GET', `/documents/${docId}/file`)).status, 403);

  const file = await owner.call('GET', `/documents/${docId}/file`);
  assert.deepEqual(file.body, PDF);
  assert.equal(file.headers.get('cache-control'), 'no-store');
  assert.equal((await owner.call('POST', `/cases/${id}/status`, { status: 'completed' })).status, 409);
  assert.equal((await owner.call('POST', `/cases/${id}/status`, { status: 'needs_fix' })).status, 400);
  for (const status of ['ready', 'submitted', 'completed']) assert.equal((await owner.call('POST', `/cases/${id}/status`, { status })).status, 200);

  const view = (await asha.call('GET', `/cases/${id}`)).body;
  assert.equal(view.case.status, 'completed');
  assert.equal(view.case.submitted_on, today());
  assert.equal(view.events[0].old_status, 'submitted');
  assert.equal(view.access.filter((a) => a.action === 'view').length, 1); // refused attempts are not views
});

test('files are encrypted, tampering is detected, replaced files are deleted', async () => {
  const id = await createCase(asha);
  const count = async () => (await readdir(process.env.STORAGE_DIR)).length;
  const start = await count();
  await asha.upload(id, { ...good, doc_type: 'passport' });
  const second = await asha.upload(id, { ...good, doc_type: 'passport' });
  assert.equal(await count(), start + 1);
  const [{ storage_key }] = await query('SELECT storage_key FROM documents WHERE id = ?', [second.body.id]);
  const target = path.join(process.env.STORAGE_DIR, storage_key);
  const raw = await readFile(target);
  assert.equal(raw.includes('SECRET-CONTENT'), false);
  const { readEncrypted } = await import('../src/lib/files.js');
  raw[raw.length - 1] ^= 1;
  await (await import('node:fs/promises')).writeFile(target, raw);
  await assert.rejects(readEncrypted(storage_key));
});

test('bad uploads and bad input are refused', async () => {
  const id = await createCase(asha);
  const doc_type = 'passport';
  assert.equal((await asha.upload(id, { ...good, doc_type }, Buffer.from('<script>alert(1)</script>'))).status, 400);
  assert.equal((await asha.upload(id, { ...good, doc_type }, Buffer.concat([PDF, Buffer.alloc(5 * 1024 * 1024)]))).status, 413);
  assert.equal((await asha.upload(id, { ...good, doc_type: 'other' })).status, 400);
  assert.equal((await asha.upload(id, { ...good, doc_type, expiry_date: '2027-02-31' })).status, 400);
  assert.equal((await asha.call('POST', '/cases', { service_id: 1, applicant_name: 'A B', country: 'ES', deadline: '2020-01-01' })).status, 400);
  assert.equal((await asha.call('POST', '/cases', { service_id: 99, applicant_name: 'A B', country: 'ES', deadline: addDays(today(), 9) })).status, 400);
  assert.equal((await asha.call('GET', '/cases/1%20OR%201=1')).status, 404);
  assert.equal((await staff.call('POST', '/cases', {})).status, 403);
});

test('a country rule replaces the general rule', async () => {
  const age = async (country) => {
    const id = await createCase(asha, { service_id: 3, country });
    const { requirements } = (await asha.call('GET', `/cases/${id}`)).body;
    assert.equal(requirements.length, 2);
    return requirements.find((r) => r.doc_type === 'source_report').max_age_days;
  };
  assert.equal(await age('ES'), 90);
  assert.equal(await age('FR'), 180);
});

test('at-risk cases come first and are emailed once', async () => {
  const id = await createCase(asha, { deadline: addDays(today(), 3) });
  assert.equal((await staff.call('GET', '/cases')).body.cases[0].id, id);
  assert.equal(await sendRiskAlerts(), 1);
  assert.equal(await sendRiskAlerts(), 0);
});

test('password reset works once and signs out old sessions', async () => {
  const { outbox } = await import('../src/lib/mailer.js');
  const old = new Client();
  await old.call('POST', '/auth/login', { email: 'other@example.com', password: PASSWORD });
  const count = outbox.length;
  assert.equal((await old.call('POST', '/auth/forgot', { email: 'nobody@example.com' })).status, 202);
  assert.equal((await old.call('POST', '/auth/forgot', { email: 'other@example.com' })).status, 202);
  for (let i = 0; i < 50 && outbox.length === count; i += 1) await new Promise((r) => setTimeout(r, 20));
  assert.equal(outbox.length, count + 1);
  const token = outbox.at(-1).text.match(/reset#(\S+)/)[1];
  const [stored] = await query('SELECT token_hash FROM password_resets');
  assert.notEqual(stored.token_hash, token);
  const change = () => new Client().call('POST', '/auth/reset', { token, password: 'a brand new password' });
  const both = await Promise.all([change(), change()]);
  assert.deepEqual(both.map((r) => r.status).sort(), [204, 400]);
  assert.equal((await old.call('GET', '/auth/me')).status, 401);
  assert.equal((await old.call('POST', '/auth/login', { email: 'other@example.com', password: PASSWORD })).status, 401);
  assert.equal((await old.call('POST', '/auth/login', { email: 'other@example.com', password: 'a brand new password' })).status, 200);
  await query("INSERT INTO password_resets SELECT SHA2('late', 256), id, UTC_TIMESTAMP() - INTERVAL 1 MINUTE FROM users LIMIT 1");
  assert.equal((await old.call('POST', '/auth/reset', { token: 'late', password: PASSWORD })).status, 400);
});

test('files are deleted after a case is completed, but history stays', async () => {
  const { deleteOldFiles } = await import('../src/lib/retention.js');
  const [{ id }] = await query("SELECT id FROM cases WHERE status = 'completed' LIMIT 1");
  const before = (await readdir(process.env.STORAGE_DIR)).length;
  assert.equal(await deleteOldFiles(30), 0);
  await query("UPDATE case_events SET created_at = created_at - INTERVAL 31 DAY WHERE case_id = ?", [id]);
  assert.equal(await deleteOldFiles(30), 3);
  assert.equal((await readdir(process.env.STORAGE_DIR)).length, before - 3);
  const view = (await asha.call('GET', `/cases/${id}`)).body;
  assert.equal(view.documents.length, 0);
  assert.ok(view.access.length > 0);
});

test('repeated wrong passwords are blocked', async () => {
  const c = new Client();
  let last;
  for (let i = 0; i < 21; i += 1) last = await c.call('POST', '/auth/login', { email: 'x@example.com', password: 'nope' });
  assert.equal(last.status, 429);
});
