import nodemailer from 'nodemailer';
import { config } from '../config.js';

const transport = config.smtp ? nodemailer.createTransport(config.smtp) : null;

export const outbox = []; // filled only during tests

// A failed email must never undo a saved status change, so errors are only logged.
export async function sendMail(to, subject, text) {
  if (!transport) {
    if (process.env.NODE_ENV === 'test') outbox.push({ to, subject, text });
    // The text can hold a reset link, so it is never printed in production.
    else console.log(`[email not sent, SMTP is off] to=${to} subject="${subject}"${config.production ? '' : `\n${text}\n`}`);
    return true;
  }
  try {
    await transport.sendMail({ from: config.mailFrom, to, subject, text });
    return true;
  } catch (err) {
    console.error('Email failed:', err.message);
    return false;
  }
}

const TEXT = {
  checking: 'Your documents passed the automatic checks and are waiting for staff review.',
  needs_fix: 'Something needs your attention. Open the case to see what to fix.',
  ready: 'Your documents are approved and ready to be submitted.',
  submitted: 'Your application has been submitted.',
  completed: 'Your case is complete.',
};

// No document details in emails, because email is not a private channel.
export const sendStatusMail = (to, caseId, status) =>
  sendMail(to, `Case #${caseId}: status update`, `${TEXT[status]}\n\nSign in to ClearCase to see the details.`);
