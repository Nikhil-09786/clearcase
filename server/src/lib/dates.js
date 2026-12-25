// Dates are 'YYYY-MM-DD' strings, so they compare correctly as text.
const DAY = 86_400_000;
// "Today" follows the office time zone. In UTC it would still be yesterday in India until 5:30 am.
const timeZone = process.env.APP_TIMEZONE || 'Asia/Kolkata';
export function today(at = new Date()) {
  const parts = new Intl.DateTimeFormat('en-US', { timeZone, year: 'numeric', month: '2-digit', day: '2-digit' }).formatToParts(at);
  const get = (type) => parts.find((p) => p.type === type).value;
  return `${get('year')}-${get('month')}-${get('day')}`;
}
export const addDays = (date, n) => new Date(Date.parse(date) + n * DAY).toISOString().slice(0, 10);
export const daysBetween = (from, to) => Math.round((Date.parse(to) - Date.parse(from)) / DAY);

// A case is at risk when its expected finish date falls after the deadline.
export function riskOf({ status, deadline, submitted_on, typical_days }, now = today()) {
  const expectedFinish = addDays(submitted_on ?? now, typical_days);
  return {
    days_left: daysBetween(now, deadline),
    expected_finish: expectedFinish,
    at_risk: status !== 'completed' && expectedFinish > deadline,
  };
}
