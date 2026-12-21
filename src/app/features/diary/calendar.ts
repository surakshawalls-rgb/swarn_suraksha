export type Schedule = {
  day: string;
  time: string;
  repeat: 'none' | 'daily' | 'weekly' | 'monthly' | 'yearly';
  state: 'scheduled' | 'completed' | 'cancelled';
};
export function indiaDay(now = new Date()) {
  return new Date(now.getTime() + 330 * 60000).toISOString().slice(0, 10);
}
export function monthDays(day: string, delta = 0) {
  const first = new Date(day.slice(0, 7) + '-01T00:00:00Z');
  first.setUTCMonth(first.getUTCMonth() + delta);
  const dates: string[] = [];
  const month = first.getUTCMonth();
  while (first.getUTCMonth() === month) {
    dates.push(first.toISOString().slice(0, 10));
    first.setUTCDate(first.getUTCDate() + 1);
  }
  return dates;
}
export function occurs(s: Schedule, day: string) {
  if (day === s.day) return true;
  if (day < s.day || s.state !== 'scheduled') return false;
  switch (s.repeat) {
    case 'daily':
      return true;
    case 'weekly':
      return (Date.parse(day) - Date.parse(s.day)) % 604800000 === 0;
    case 'monthly':
      return day.slice(8) === s.day.slice(8);
    case 'yearly':
      return day.slice(5) === s.day.slice(5);
    default:
      return false;
  }
}
export function overdue(s: Schedule, now = new Date()) {
  return (
    s.state === 'scheduled' &&
    s.repeat === 'none' &&
    (s.time ? Date.parse(s.day + 'T' + s.time + ':00+05:30') < now.getTime() : s.day < indiaDay(now))
  );
}
