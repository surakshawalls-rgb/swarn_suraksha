// India has a fixed UTC+05:30 offset. Keep the app and public API independent
// of the local time zone of the phone or server.
const minute = 60_000;
const hour = 60 * minute;
const day = 24 * hour;
const offset = 330 * minute;
const hours = [9, 12, 15, 18] as const;
export const gracePeriodMinutes = 15;
export const refreshTimesIST = hours.map(h => String(h).padStart(2, '0') + ':00');
export const scheduleLabel = hours.map(h => (h % 12 || 12) + (h < 12 ? ' AM' : ' PM')).join(', ') + ' IST';

export function rateSchedule(now = Date.now()) {
  const start = Math.floor((now + offset) / day) * day - offset;
  let expected = start - day + hours[hours.length - 1] * hour;
  let next = start + day + hours[0] * hour;
  for (const h of hours) {
    const slot = start + h * hour;
    if (slot > now) {
      next = slot;
      break;
    }
    if (now >= slot + gracePeriodMinutes * minute) expected = slot;
  }
  return { expected, next };
}

export function freshness(fetchedAt: number, now = Date.now()) {
  const { expected, next } = rateSchedule(now);
  return {
    isStale: fetchedAt < expected,
    ageMinutes: Math.max(0, Math.floor((now - fetchedAt) / minute)),
    expectedRefreshAt: new Date(expected).toISOString(),
    nextScheduledRefreshAt: new Date(next).toISOString(),
    refreshTimesIST,
    timezone: 'Asia/Kolkata',
    gracePeriodMinutes,
  };
}
