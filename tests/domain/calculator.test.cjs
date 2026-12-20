const { test } = require('node:test'),
  assert = require('node:assert/strict');
const { Calculator, Tape, evaluate, display } = require('../../.test-build/calc/engine.js');
const { fillResult } = require('../../.test-build/calc/result-field.js');
test('only a confirmed visible decimal field receives the result without submitting', () => {
  const events = [];
  const field = {
    value: '3',
    inputMode: 'decimal',
    isConnected: true,
    getClientRects: () => [{}],
    closest: () => null,
    dispatchEvent: (e) => events.push(e.type),
  };
  assert.equal(
    fillResult(field, '5', 'Amount', () => false),
    false,
  );
  assert.equal(field.value, '3');
  assert.equal(
    fillResult(field, '5', 'Amount', () => true),
    true,
  );
  assert.equal(field.value, '5');
  field.readOnly = true;
  assert.equal(
    fillResult(field, '6', 'Amount', () => true),
    false,
  );
  assert.deepEqual(events, ['input']);
});
const data = new Map();
global.localStorage = { getItem: (k) => data.get(k), setItem: (k, v) => data.set(k, v) };
const make = (id = crypto.randomUUID()) => new Calculator(new Tape(id));
function enter(keys, c = make()) {
  for (const k of keys) c.press(k);
  return c;
}
for (const [x, y] of Object.entries({
  '2+3*4': '14',
  '(2+3)*4': '20',
  '100+20%': '120',
  '100-20%': '80',
  '0.1+0.2': '0.3',
  '5+5=+5': '15',
  '5+5=8': '8',
  '12.3.4': '12.34',
  '.5+.5': '1',
  '5+-*/2': '2.5',
  '(5+3': '8',
})) {
  test(x, () => assert.equal(enter(x + '=').expression, y));
}
test('memory', () => {
  const c = enter(['1', '0', 'M+', 'C', '4', 'M-', 'C', 'MR']);
  assert.equal(c.expression, '6');
  c.press('MC');
  assert.equal(c.tape.memory, '0');
});
test('persistence and isolation', () => {
  const c = enter('2+5=', make('a'));
  c.tape.entries[0].note = 'sale';
  c.tape.save();
  assert.deepEqual(make('a').tape.entries, c.tape.entries);
  assert.equal(make('b').tape.entries.length, 0);
});
test('recall', () => {
  const c = enter('2+3=7+');
  const e = c.tape.entries[0];
  c.insert(e.result);
  assert.equal(c.preview, '12');
  c.set(e.expression);
  assert.equal(c.preview, '5');
});
test('zero division', () => {
  const c = enter('9/0=');
  assert.equal(c.error, 'Cannot divide by zero');
  assert.equal(c.tape.entries.length, 0);
});
test('incomplete', () => {
  for (const x of ['=', '+=', '5+=']) assert.equal(enter(x).tape.entries.length, 0);
});
test('large', () => assert.match(display(evaluate('999999999999*999999999999')), /e\+23/));
test('paste', () => {
  const c = make();
  c.paste('abc$12.34xyz');
  assert.equal(c.expression, '');
  c.paste('₹1,23,456.78');
  assert.equal(c.expression, '123456.78');
});
test('double equals', () => assert.equal(enter('5+5==').tape.entries.length, 1));
const { estimate, fields } = require('../../.test-build/calc/tools.js');
function calc(t, values, o = '') {
  return estimate(
    t,
    Object.fromEntries(fields[t].map((f, i) => [f, values[i]])),
    o,
    'Bhar',
    'g',
    '2026-01-01',
    '2026-01-31',
    true,
  ).at(-1).value;
}
test('valuation and conversion', () => {
  assert.equal(calc('Metal value', ['10.5', '120000', '8', '2', '3']), '142758');
  assert.equal(calc('Weight conversion', ['1']), '11.6638');
  assert.equal(calc('Purity conversion', ['12', '22', '24']), '11');
  assert.equal(calc('Old gold exchange', ['10', '500', '10']), '450');
});
test('finance', () => {
  assert.equal(calc('GST', ['103', '3'], 'Inclusive'), '100');
  assert.equal(calc('Profit & margin', ['80', '100']), '20');
  assert.equal(calc('Girvi interest', ['1000', '2', '100'], 'Compound'), '920');
  assert.equal(calc('Loan eligibility', ['10', '500', '75']), '375');
  assert.throws(() => calc('Loan eligibility', ['10', '500', '105']));
});
test('manual Save and equals share one record and deletion re-enables Save', () => {
  const calc = enter('100+18%');
  calc.saveResult();
  calc.press('=');
  assert.equal(calc.tape.entries.length, 1);
  assert.equal(calc.saved, true);
  calc.tape.entries = [];
  assert.equal(calc.saved, false);
  calc.saveResult();
  assert.equal(calc.tape.entries[0].expression, '100+18%');
  assert.equal(calc.tape.entries[0].result, '118');
});
