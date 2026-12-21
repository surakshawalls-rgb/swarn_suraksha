const test = require('node:test');
const assert = require('node:assert/strict');
const {
  indiaDay,
  monthDays,
  occurs,
  overdue,
} = require('../../.test-build/diary/features/diary/calendar.js');
test('India day boundary, leap day and month navigation', () => {
  assert.equal(indiaDay(new Date('2026-12-31T18:30Z')), '2027-01-01');
  assert.equal(monthDays('2028-01-31', 1).length, 29);
  assert.equal(monthDays('2027-01-01', -1)[0], '2026-12-01');
});
test('recurrence skips missing days, stops on cancellation and never backfills', () => {
  const task = { day: '2028-01-31', repeat: 'monthly', state: 'scheduled' };
  assert.ok(!occurs(task, '2028-02-29'));
  assert.ok(occurs(task, '2028-03-31'));
  assert.ok(!occurs(task, '2027-12-31'));
  assert.ok(!occurs({ ...task, state: 'cancelled' }, '2028-03-31'));
  assert.ok(occurs({ ...task, repeat: 'weekly' }, '2028-02-07'));
  assert.ok(overdue({ ...task, repeat: 'none', time: '11:00' }, new Date('2028-01-31T06:00Z')));
});
