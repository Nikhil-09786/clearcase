import assert from 'node:assert/strict';
import test from 'node:test';
import { checkDocument } from '../src/lib/checks.js';
import { riskOf, today } from '../src/lib/dates.js';
import { canMove } from '../src/lib/stages.js';

const now = '2026-06-01';
const run = (doc, requirement = {}, applicantName = 'José García') =>
  Object.fromEntries(checkDocument({
    doc: { name_on_doc: 'GARCIA, JOSE', ...doc }, requirement: { max_age_days: null, needs_expiry: false, ...requirement },
    applicantName, deadline: '2026-07-01', now,
  }).map((c) => [c.rule, c.result]));

test('names ignore order, case and accents', () => {
  assert.equal(run({}).name, 'pass');
  assert.equal(run({ name_on_doc: 'Jose M Garcia' }).name, 'warning');
  assert.equal(run({ name_on_doc: 'Maria Garcia' }).name, 'fail');
  assert.equal(run({ name_on_doc: '--' }).name, 'fail');
  assert.equal(run({ name_on_doc: 'निखिल यादव' }, {}, 'निखिल यादव').name, 'pass');
});
test('expiry: missing, past, before the deadline, valid', () => {
  const rule = { needs_expiry: true };
  assert.equal(run({}, rule).expiry, 'fail');
  assert.equal(run({ expiry_date: '2026-05-31' }, rule).expiry, 'fail');
  assert.equal(run({ expiry_date: '2026-06-15' }, rule).expiry, 'warning');
  assert.equal(run({ expiry_date: '2026-07-01' }, rule).expiry, 'pass');
});
test('age: missing, future, exact limit, too old by the deadline', () => {
  const rule = { max_age_days: 90 };
  assert.equal(run({}, rule).age, 'fail');
  assert.equal(run({ issue_date: '2026-06-02' }, rule).age, 'fail');
  assert.equal(run({ issue_date: '2026-03-03' }, rule).age, 'warning'); // exactly 90 days today
  assert.equal(run({ issue_date: '2026-03-02' }, rule).age, 'fail');
  assert.equal(run({ issue_date: '2026-05-20' }, rule).age, 'pass');
});
test('risk compares the expected finish with the deadline', () => {
  const base = { status: 'draft', submitted_on: null, typical_days: 15 };
  assert.equal(riskOf({ ...base, deadline: '2026-06-16' }, now).at_risk, false);
  assert.equal(riskOf({ ...base, deadline: '2026-06-15' }, now).at_risk, true);
  assert.equal(riskOf({ ...base, status: 'submitted', submitted_on: '2026-05-25', deadline: '2026-06-10' }, now).at_risk, false);
  assert.equal(riskOf({ ...base, status: 'completed', deadline: '2026-01-01' }, now).at_risk, false);
});
test('today follows India time, not UTC', () => {
  assert.equal(today(new Date('2026-06-01T18:29:00Z')), '2026-06-01');
  assert.equal(today(new Date('2026-06-01T18:30:00Z')), '2026-06-02');
});
test('stages reject shortcuts and wrong roles', () => {
  assert.equal(canMove('draft', 'completed', 'admin'), false);
  assert.equal(canMove('checking', 'ready', 'customer'), false);
  assert.equal(canMove('checking', 'ready', 'staff'), true);
});
