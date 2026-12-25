// Reads the two 44-character lines at the bottom of a passport (ICAO 9303, TD3 format).
const valueOf = (ch) => (ch === '<' ? 0 : /\d/.test(ch) ? Number(ch) : ch.charCodeAt(0) - 55); // A=10 ... Z=35
export const checkDigit = (text) => [...text].reduce((sum, ch, i) => sum + valueOf(ch) * [7, 3, 1][i % 3], 0) % 10;

// Letters that OCR often returns where only a digit is possible.
const LOOKALIKE = { O: '0', Q: '0', D: '0', I: '1', L: '1', Z: '2', S: '5', G: '6', B: '8' };
const digits = (text) => text.replace(/[A-Z]/g, (ch) => LOOKALIKE[ch] ?? ch);

function isoDate(yymmdd) {
  const date = `20${yymmdd.slice(0, 2)}-${yymmdd.slice(2, 4)}-${yymmdd.slice(4, 6)}`;
  const parsed = new Date(`${date}T00:00:00Z`);
  return !Number.isNaN(parsed.getTime()) && parsed.toISOString().startsWith(date) ? date : null;
}

// Returns { name, expiry }, or null when the lines can't be trusted.
export function parsePassport(text) {
  const lines = text.toUpperCase().split('\n').map((l) => l.replace(/[^A-Z0-9<]/g, '')).filter((l) => l.length >= 40);
  const at = lines.findIndex((l) => /^P[A-Z<]/.test(l));
  const second = lines[at + 1];
  if (at < 0 || !second) return null;

  const expiry = digits(second.slice(21, 27));
  if (!/^\d{6}$/.test(expiry) || String(checkDigit(expiry)) !== digits(second[27] ?? '')) return null;
  const date = isoDate(expiry);
  if (!date) return null;

  // Names have no check digit, so the person must confirm this value.
  const [surname, given = ''] = lines[at].slice(5).split('<<');
  const name = `${given} ${surname}`.replace(/</g, ' ').replace(/\s+/g, ' ').trim();
  return /^[A-Z ]{2,}$/.test(name) ? { name, expiry: date } : null;
}
