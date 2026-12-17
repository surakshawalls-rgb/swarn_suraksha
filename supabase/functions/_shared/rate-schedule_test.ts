import { freshness, rateSchedule, refreshTimesIST } from './rate-schedule.ts';

function equal(actual: unknown, expected: unknown) {
  if (actual !== expected) throw new Error('Expected ' + expected + ', got ' + actual);
}

Deno.test('four daily IST refreshes and 15-minute stale grace period', () => {
  equal(refreshTimesIST.join(','), '09:00,12:00,15:00,18:00');
  const slots = ['2026-12-31T12:30Z', '2027-01-01T03:30Z', '2027-01-01T06:30Z',
    '2027-01-01T09:30Z', '2027-01-01T12:30Z', '2027-01-02T03:30Z'].map(Date.parse);
  for (let i = 1; i <= 4; i++) {
    const time = slots[i];
    equal(rateSchedule(time - 1).next, time);
    equal(rateSchedule(time).next, slots[i + 1]);
    equal(freshness(slots[i - 1], time + 899999).isStale, false);
    equal(freshness(slots[i - 1], time + 900000).isStale, true);
    equal(freshness(time, time + 900000).isStale, false);
  }
});

Deno.test('no 1 PM refresh and correct midnight rollover in India', () => {
  const noon = Date.parse('2026-12-31T12:00:00+05:30');
  const atOne = freshness(noon, noon + 3600000);
  equal(atOne.isStale, false);
  equal(atOne.nextScheduledRefreshAt, '2026-12-31T09:30:00.000Z');
  const midnight = rateSchedule(Date.parse('2027-01-01T00:00:00+05:30'));
  equal(midnight.expected, Date.parse('2026-12-31T18:00:00+05:30'));
  equal(midnight.next, Date.parse('2027-01-01T09:00:00+05:30'));
});
