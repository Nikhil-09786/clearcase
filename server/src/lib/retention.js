import { config } from '../config.js';
import { query } from '../db.js';
import { removeFile } from './files.js';

// Deletes ID scans that are no longer needed. The case history and access log stay.
export async function deleteOldFiles(days = config.retentionDays) {
  const docs = await query(
    `SELECT DISTINCT d.id, d.storage_key FROM documents d
       JOIN cases c ON c.id = d.case_id
       JOIN case_events e ON e.case_id = c.id AND e.new_status = 'completed'
      WHERE c.status = 'completed' AND d.is_current = TRUE AND e.created_at <= CURRENT_TIMESTAMP - INTERVAL ? DAY`, [days]);
  for (const doc of docs) {
    await removeFile(doc.storage_key); // file first: if this fails, the row still points to it
    await query('UPDATE documents SET is_current = FALSE WHERE id = ?', [doc.id]);
  }
  return docs.length;
}
