import { daysBetween, today } from './dates.js';

// "José  GARCÍA-López" -> ['garcia', 'jose', 'lopez']
const nameParts = (name) =>
  name.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase().split(/[^\p{L}]+/u).filter(Boolean).sort();

function checkName(applicant, onDoc) {
  const a = nameParts(applicant);
  const b = nameParts(onDoc);
  if (a.length && a.join(' ') === b.join(' ')) return ['pass', 'Name matches the application.'];
  const [short, long] = a.length <= b.length ? [a, b] : [b, a];
  if (short.length && short.every((part) => long.includes(part))) {
    return ['warning', `"${onDoc}" is only a partial match for "${applicant}". Staff will confirm it.`];
  }
  return ['fail', `"${onDoc}" does not match the applicant name "${applicant}".`];
}

function checkExpiry(expiry, deadline, now) {
  if (!expiry) return ['fail', 'Expiry date is missing.'];
  if (expiry < now) return ['fail', `This document expired on ${expiry}.`];
  if (expiry < deadline) return ['warning', `This document expires on ${expiry}, before your deadline.`];
  return ['pass', 'Valid past your deadline.'];
}

function checkAge(issued, maxAge, deadline, now) {
  if (!issued) return ['fail', 'Issue date is missing.'];
  if (issued > now) return ['fail', 'Issue date is in the future.'];
  if (maxAge == null) return ['pass', 'Issue date looks right.'];
  if (daysBetween(issued, now) > maxAge) return ['fail', `Issued more than ${maxAge} days ago. A newer one is needed.`];
  if (daysBetween(issued, deadline) > maxAge) return ['warning', `This will be over ${maxAge} days old by your deadline.`];
  return ['pass', `Recent enough (limit is ${maxAge} days).`];
}

// A pure function: no database and no clock of its own, so it is easy to test.
export function checkDocument({ doc, requirement, applicantName, deadline, now = today() }) {
  const results = [['name', ...checkName(applicantName, doc.name_on_doc)]];
  if (requirement.needs_expiry) results.push(['expiry', ...checkExpiry(doc.expiry_date, deadline, now)]);
  if (requirement.max_age_days != null || doc.issue_date) {
    results.push(['age', ...checkAge(doc.issue_date, requirement.max_age_days, deadline, now)]);
  }
  return results.map(([rule, result, message]) => ({ rule, result, message: message.slice(0, 255) }));
}
