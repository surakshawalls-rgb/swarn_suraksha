const { test } = require('node:test');
const assert = require('node:assert/strict');
const { almanac, panchak } = require('../../.test-build/diary/features/diary/panchang.js');
const { holidays } = require('../../.test-build/diary/features/diary/observances.js');
test('calendar contains official and calculated occasions without duplicate keys', () => {
  for (const [day, key] of Object.entries({
    '2026-11-08': 'diwali',
    '2026-03-04': 'holi',
    '2027-10-29': 'diwali',
    '2027-03-23': 'holi',
    '2026-12-25': 'christmas',
    '2027-01-01': 'new_year',
    '2026-11-06': 'dhanteras',
  })) {
    const a = almanac(day, 'New Delhi');
    assert.equal(a.festivals.filter((f) => f.key === key).length, 1, day);
    assert.ok(a.rows.every(([label, value]) => label && value && !value.includes('undefined')));
  }
  assert.equal(holidays('2027-08-15').filter((f) => f.kind === 'holiday').length, 2);
  assert.equal(holidays('2028-10-29').length, 0);
});
test('Panchak includes both partial civil days and stops after the end', () => {
  const first = panchak('2026-11-17');
  assert.match(first.from, /17 Nov, 15:3[0-2]/);
  assert.equal(panchak('2026-11-16'), null);
  assert.deepEqual(panchak('2026-11-22'), first);
  assert.equal(panchak('2026-11-23'), null);
});
test('local sunrise varies by city and leap day is supported', () => {
  const sunrise = (c) => almanac('2028-02-29', c).rows.find((r) => r[0].startsWith('सूर्योदय'))[1];
  assert.notEqual(sunrise('New Delhi'), sunrise('Kolkata'));
});
