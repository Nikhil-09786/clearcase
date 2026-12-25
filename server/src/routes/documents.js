import { Router } from 'express';
import multer from 'multer';
import { z } from 'zod';
import { query, transaction } from '../db.js';
import { HttpError } from '../lib/errors.js';
import { detectType, readEncrypted, removeFile, saveEncrypted } from '../lib/files.js';
import { canUpload } from '../lib/stages.js';
import { requireRole } from '../middleware/auth.js';
import { isHandler, loadCase, requirementsFor, saveChecks } from './cases.js';

export const documentsRouter = Router();
const upload = multer({ storage: multer.memoryStorage(), limits: { fileSize: 5 * 1024 * 1024, files: 1, fields: 10 } });
const optionalDate = z.preprocess((v) => (v === '' || v === undefined ? null : v), z.iso.date('Enter a valid date.').nullable());
const fields = z.object({
  doc_type: z.string().max(40),
  name_on_doc: z.string().trim().min(2, 'Enter the name shown on the document.').max(120),
  issue_date: optionalDate,
  expiry_date: optionalDate,
});

documentsRouter.post('/cases/:id/documents', requireRole('customer'), upload.single('file'), async (req, res) => {
  const data = fields.parse(req.body);
  if (!req.file) throw new HttpError(400, 'Choose a file.');
  const mime = detectType(req.file.buffer);
  if (!mime) throw new HttpError(400, 'Upload a PDF, JPG or PNG file.');

  let newKey;
  try {
    const result = await transaction(async (conn) => {
      const kase = await loadCase(req.params.id, req.user, conn, true);
      if (!canUpload(kase.status)) throw new HttpError(409, 'Documents are locked while the case is being handled.');
      const requirement = (await requirementsFor(kase, conn)).find((r) => r.doc_type === data.doc_type);
      if (!requirement) throw new HttpError(400, 'This document is not on the checklist.');

      const old = await query('SELECT storage_key FROM documents WHERE case_id = ? AND doc_type = ? AND is_current = TRUE', [kase.id, data.doc_type], conn);
      await query('UPDATE documents SET is_current = FALSE WHERE case_id = ? AND doc_type = ?', [kase.id, data.doc_type], conn);
      newKey = await saveEncrypted(req.file.buffer);
      const { insertId } = await query(
        `INSERT INTO documents (case_id, doc_type, storage_key, original_name, mime_type, name_on_doc, issue_date, expiry_date)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
        [kase.id, data.doc_type, newKey, req.file.originalname.slice(-200), mime, data.name_on_doc, data.issue_date, data.expiry_date], conn);
      const checks = await saveChecks({ id: insertId, ...data }, requirement, kase, conn);
      await query("INSERT INTO access_logs (user_id, document_id, action) VALUES (?, ?, 'upload')", [req.user.id, insertId], conn);
      return { id: insertId, checks, old };
    });
    // Replaced files are deleted, so old ID scans don't pile up.
    await Promise.all(result.old.map((d) => removeFile(d.storage_key)));
    res.status(201).json({ id: result.id, checks: result.checks });
  } catch (err) {
    if (newKey) {
      const [saved] = await query('SELECT id FROM documents WHERE storage_key = ?', [newKey]);
      if (!saved) await removeFile(newKey);
    }
    throw err;
  }
});

documentsRouter.get('/documents/:id/file', async (req, res) => {
  const [doc] = await query('SELECT * FROM documents WHERE id = ? AND is_current = TRUE', [Number(req.params.id) || 0]);
  if (!doc) throw new HttpError(404, 'Document not found.');
  const kase = await loadCase(doc.case_id, req.user);
  if (kase.customer_id !== req.user.id && !isHandler(req.user, kase)) throw new HttpError(403, 'Take this case before opening its documents.');
  const file = await readEncrypted(doc.storage_key);
  // Log before sending: if the log can't be written, the file isn't shown.
  await query("INSERT INTO access_logs (user_id, document_id, action) VALUES (?, ?, 'view')", [req.user.id, doc.id]);
  res.set({
    'Content-Type': doc.mime_type,
    'Content-Disposition': `inline; filename*=UTF-8''${encodeURIComponent(doc.original_name.toWellFormed())}`,
    'Cache-Control': 'no-store',
  });
  res.send(file);
});
