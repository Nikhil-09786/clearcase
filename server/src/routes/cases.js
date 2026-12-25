import { Router } from 'express';
import { z } from 'zod';
import { query, transaction } from '../db.js';
import { checkDocument } from '../lib/checks.js';
import { riskOf, today } from '../lib/dates.js';
import { HttpError } from '../lib/errors.js';
import { sendStatusMail } from '../lib/mailer.js';
import { canMove, canUpload, nextStages } from '../lib/stages.js';
import { requireRole } from '../middleware/auth.js';

export const casesRouter = Router();
const isStaff = (user) => user.role !== 'customer';
const idParam = (value) => {
  const id = Number(value);
  if (!Number.isInteger(id) || id < 1 || id > 4294967295) throw new HttpError(404, 'Case not found.');
  return id;
};

// Used by every case route. Someone else's case gives 404, so its existence isn't revealed.
export async function loadCase(rawId, user, conn, lock = false) {
  const [row] = await query(
    `SELECT c.*, s.name AS service_name, s.typical_days, cu.name AS customer_name, cu.email AS customer_email, st.name AS staff_name
       FROM cases c JOIN services s ON s.id = c.service_id JOIN users cu ON cu.id = c.customer_id
       LEFT JOIN users st ON st.id = c.staff_id
      WHERE c.id = ? ${lock ? 'FOR UPDATE' : ''}`, [idParam(rawId)], conn);
  if (!row || (!isStaff(user) && row.customer_id !== user.id)) throw new HttpError(404, 'Case not found.');
  return row;
}

// Least privilege: staff work only on cases assigned to them.
export const isHandler = (user, kase) => user.role === 'admin' || (user.role === 'staff' && kase.staff_id === user.id);

export async function requirementsFor(kase, conn) {
  const rows = await query(
    `SELECT doc_type, label, max_age_days, needs_expiry FROM requirements
      WHERE service_id = ? AND (country IS NULL OR country = ?)
      ORDER BY country IS NULL DESC, id`, [kase.service_id, kase.country], conn);
  // General rows come first, so a country row overwrites the same doc_type.
  return [...new Map(rows.map((r) => [r.doc_type, { ...r, needs_expiry: Boolean(r.needs_expiry) }])).values()];
}

export async function saveChecks(doc, requirement, kase, conn) {
  const results = checkDocument({ doc, requirement, applicantName: kase.applicant_name, deadline: kase.deadline });
  await query('DELETE FROM check_results WHERE document_id = ?', [doc.id], conn);
  for (const r of results) {
    await query('INSERT INTO check_results (document_id, rule, result, message) VALUES (?, ?, ?, ?)', [doc.id, r.rule, r.result, r.message], conn);
  }
  return results;
}

// Status and history change in the same transaction, so they can't disagree.
async function move(conn, kase, to, { role, userId = null, note = null }) {
  if (!canMove(kase.status, to, role)) throw new HttpError(409, `A case can't go from ${kase.status} to ${to} here.`);
  const submittedOn = to === 'submitted' ? today() : to === 'completed' ? kase.submitted_on : null;
  await query('UPDATE cases SET status = ?, submitted_on = ? WHERE id = ?', [to, submittedOn, kase.id], conn);
  await query('INSERT INTO case_events (case_id, old_status, new_status, note, changed_by) VALUES (?, ?, ?, ?, ?)',
    [kase.id, kase.status, to, note, userId], conn);
  kase.status = to;
}

casesRouter.get('/services', async (req, res) => {
  res.json({ services: await query('SELECT id, name, typical_days FROM services ORDER BY id') });
});

const isoDate = z.iso.date('Enter a valid date.');
const newCase = z.object({
  service_id: z.number().int().positive(),
  applicant_name: z.string().trim().min(2, 'Enter the full name on the passport.').max(120),
  country: z.string().regex(/^[A-Z]{2}$/, 'Choose a country.'),
  deadline: isoDate,
});

casesRouter.post('/cases', requireRole('customer'), async (req, res) => {
  const data = newCase.parse(req.body);
  if (data.deadline < today()) throw new HttpError(400, 'The deadline must be today or later.');
  const id = await transaction(async (conn) => {
    const [service] = await query('SELECT id FROM services WHERE id = ?', [data.service_id], conn);
    if (!service) throw new HttpError(400, 'Choose a service.');
    const { insertId } = await query(
      'INSERT INTO cases (customer_id, service_id, applicant_name, country, deadline) VALUES (?, ?, ?, ?, ?)',
      [req.user.id, data.service_id, data.applicant_name, data.country, data.deadline], conn);
    await query("INSERT INTO case_events (case_id, new_status, changed_by) VALUES (?, 'draft', ?)", [insertId, req.user.id], conn);
    return insertId;
  });
  res.status(201).json({ id });
});

casesRouter.get('/cases', async (req, res) => {
  const staff = isStaff(req.user);
  const rows = await query(
    `SELECT c.id, c.applicant_name, c.country, c.deadline, c.status, c.submitted_on, c.staff_id,
            s.name AS service_name, s.typical_days, st.name AS staff_name
       FROM cases c JOIN services s ON s.id = c.service_id LEFT JOIN users st ON st.id = c.staff_id
      ${staff ? '' : 'WHERE c.customer_id = ?'}`, staff ? [] : [req.user.id]);
  const done = (c) => Number(c.status === 'completed');
  const cases = rows.map((r) => ({ ...r, ...riskOf(r) }))
    .sort((a, b) => done(a) - done(b) || b.at_risk - a.at_risk || a.deadline.localeCompare(b.deadline) || a.id - b.id);
  res.json({ cases });
});

casesRouter.get('/cases/:id', async (req, res) => {
  const kase = await loadCase(req.params.id, req.user);
  const mayOpen = kase.customer_id === req.user.id || isHandler(req.user, kase);
  const requirements = await requirementsFor(kase);
  const events = await query(
    `SELECT e.id, e.old_status, e.new_status, e.note, e.created_at, u.name AS changed_by
       FROM case_events e LEFT JOIN users u ON u.id = e.changed_by WHERE e.case_id = ? ORDER BY e.id DESC`, [kase.id]);
  let documents = [];
  let access = [];
  if (mayOpen) {
    documents = await query(
      `SELECT id, doc_type, original_name, name_on_doc, issue_date, expiry_date, created_at
         FROM documents WHERE case_id = ? AND is_current = TRUE`, [kase.id]);
    const checks = await query(
      `SELECT r.document_id, r.rule, r.result, r.message FROM check_results r
         JOIN documents d ON d.id = r.document_id WHERE d.case_id = ? AND d.is_current = TRUE ORDER BY r.id`, [kase.id]);
    documents = documents.map((d) => ({ ...d, checks: checks.filter((c) => c.document_id === d.id) }));
    access = await query(
      `SELECT l.id, l.action, l.created_at, u.name AS user_name, u.role, d.doc_type
         FROM access_logs l JOIN users u ON u.id = l.user_id JOIN documents d ON d.id = l.document_id
        WHERE d.case_id = ? ORDER BY l.id DESC LIMIT 50`, [kase.id]);
  }
  const { risk_alerted_at, customer_email, ...safe } = kase;
  const handles = isHandler(req.user, kase);
  res.json({
    case: { ...safe, ...riskOf(kase) }, requirements, documents, events, access,
    permissions: {
      can_open: mayOpen,
      can_upload: kase.customer_id === req.user.id && canUpload(kase.status),
      can_claim: req.user.role === 'staff' && kase.staff_id === null && kase.status !== 'completed',
      next: isStaff(req.user) && !handles ? [] : nextStages(kase.status, req.user.role),
    },
  });
});

// Customer asks for a check. Rules run again here, because dates may have passed since the upload.
casesRouter.post('/cases/:id/check', requireRole('customer'), async (req, res) => {
  const result = await transaction(async (conn) => {
    const kase = await loadCase(req.params.id, req.user, conn, true);
    await move(conn, kase, 'checking', { role: 'customer', userId: req.user.id });
    const docs = await query('SELECT * FROM documents WHERE case_id = ? AND is_current = TRUE', [kase.id], conn);
    const problems = [];
    for (const requirement of await requirementsFor(kase, conn)) {
      const doc = docs.find((d) => d.doc_type === requirement.doc_type);
      if (!doc) { problems.push(`${requirement.label} is missing`); continue; }
      const checks = await saveChecks(doc, requirement, kase, conn);
      if (checks.some((c) => c.result === 'fail')) problems.push(`${requirement.label} has a problem`);
    }
    if (problems.length) await move(conn, kase, 'needs_fix', { role: 'system', note: `${problems.join('. ')}.`.slice(0, 500) });
    return { id: kase.id, status: kase.status, problems, email: kase.customer_email };
  });
  await sendStatusMail(result.email, result.id, result.status);
  res.json({ status: result.status, problems: result.problems });
});

casesRouter.post('/cases/:id/claim', requireRole('staff'), async (req, res) => {
  await loadCase(req.params.id, req.user);
  // The WHERE clause makes this safe if two people click at the same moment.
  const { affectedRows } = await query(
    "UPDATE cases SET staff_id = ? WHERE id = ? AND staff_id IS NULL AND status <> 'completed'", [req.user.id, req.params.id]);
  if (!affectedRows) throw new HttpError(409, 'This case is already taken or complete.');
  res.status(204).end();
});

const statusChange = z.object({
  status: z.enum(['needs_fix', 'ready', 'submitted', 'completed']),
  note: z.string().trim().max(500).optional(),
});

casesRouter.post('/cases/:id/status', requireRole('staff', 'admin'), async (req, res) => {
  const { status, note } = statusChange.parse(req.body);
  if (status === 'needs_fix' && !note) throw new HttpError(400, 'Tell the customer what to fix.');
  const kase = await transaction(async (conn) => {
    const row = await loadCase(req.params.id, req.user, conn, true);
    if (!isHandler(req.user, row)) throw new HttpError(403, 'Take this case before changing it.');
    await move(conn, row, status, { role: req.user.role, userId: req.user.id, note: note || null });
    return row;
  });
  await sendStatusMail(kase.customer_email, kase.id, status);
  res.json({ status });
});
