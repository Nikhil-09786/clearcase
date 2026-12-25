import assert from 'node:assert/strict';
import test from 'node:test';
import { checkDigit, parsePassport } from '../src/mrz.js';

const line1 = 'P<UTOERIKSSON<<ANNA<MARIA'.padEnd(44, '<');
const line2 = (expiry = '300415', check = checkDigit(expiry)) => `L898902C36UTO7408122F${expiry}${check}`.padEnd(42, '<') + '06';

test('check digits match the published ICAO 9303 sample', () => {
  assert.equal(checkDigit('L898902C3'), 6);
  assert.equal(checkDigit('740812'), 2);
  assert.equal(checkDigit('120415'), 9);
});
test('reads the name and expiry, ignoring other text', () => {
  assert.deepEqual(parsePassport(`REPUBLIC\n${line1}\n${line2()}\n`), { name: 'ANNA MARIA ERIKSSON', expiry: '2030-04-15' });
});
test('repairs letters read in place of digits', () => {
  assert.equal(parsePassport(`${line1}\n${line2('3OO4I5', checkDigit('300415'))}`).expiry, '2030-04-15');
});
test('refuses a wrong check digit, an impossible date or missing lines', () => {
  assert.equal(parsePassport(`${line1}\n${line2('300415', (checkDigit('300415') + 1) % 10)}`), null);
  assert.equal(parsePassport(`${line1}\n${line2('300231')}`), null);
  assert.equal(parsePassport('hello'), null);
});
