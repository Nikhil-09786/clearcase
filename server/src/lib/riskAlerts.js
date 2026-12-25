import { query } from '../db.js';
import { riskOf } from './dates.js';
import { sendMail } from './mailer.js';

// Emails each at-risk customer once.
export async function sendRiskAlerts() {
  const rows = await query(
    `SELECT c.id, c.status, c.deadline, c.submitted_on, s.typical_days, u.email
       FROM cases c JOIN services s ON s.id = c.service_id JOIN users u ON u.id = c.customer_id
      WHERE c.status <> 'completed' AND c.risk_alerted_at IS NULL`);
  let sent = 0;
  for (const row of rows) {
    const risk = riskOf(row);
    if (!risk.at_risk) continue;
    const ok = await sendMail(row.email, `Case #${row.id}: your deadline is at risk`,
      `Your deadline is ${row.deadline}, but this case may finish around ${risk.expected_finish}.\n\nSign in to ClearCase to see what is still needed.`);
    if (!ok) continue; // try again on the next run
    await query('UPDATE cases SET risk_alerted_at = CURRENT_TIMESTAMP WHERE id = ?', [row.id]);
    sent += 1;
  }
  return sent;
}
