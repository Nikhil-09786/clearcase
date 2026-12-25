import { useState } from 'react';

export const STAGES = {
  draft: 'Draft', checking: 'Checking', needs_fix: 'Needs fix', ready: 'Ready', submitted: 'Submitted', completed: 'Completed',
};
export const COUNTRIES = {
  AE: 'United Arab Emirates', CA: 'Canada', DE: 'Germany', ES: 'Spain', FR: 'France', IN: 'India', IT: 'Italy', PT: 'Portugal', US: 'United States',
};
const dateFormat = new Intl.DateTimeFormat('en-GB', { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'UTC' });
export const showDate = (d) => dateFormat.format(new Date(`${d}T00:00:00Z`));
export const showTime = (t) => new Date(`${t.replace(' ', 'T')}Z`).toLocaleString('en-GB', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' });
export function localToday() {
  const d = new Date();
  return [d.getFullYear(), d.getMonth() + 1, d.getDate()].map((n) => String(n).padStart(2, '0')).join('-');
}

export function daysLeft(n) {
  if (n < 0) return `${-n} ${n === -1 ? 'day' : 'days'} overdue`;
  if (n === 0) return 'Due today';
  return `${n} ${n === 1 ? 'day' : 'days'} left`;
}
export const Stage = ({ value }) => <span className={`stage stage-${value}`}>{STAGES[value]}</span>;
export const ErrorText = ({ children }) => (children ? <p className="error" role="alert">{children}</p> : null);

// Runs an async action once at a time and keeps its error message.
export function useAction(fn) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const run = async (...args) => {
    if (busy) return;
    setBusy(true);
    setError('');
    try { await fn(...args); } catch (err) { setError(err.message); } finally { setBusy(false); }
  };
  return { run, busy, error };
}
