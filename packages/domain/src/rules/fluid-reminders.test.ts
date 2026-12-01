import { describe, expect, it } from 'vitest';
import { fluidReminderTimes } from './fluid-reminders.js';

// Local-time constructors keep the tests independent of the machine's time zone.
const at = (day: number, hour: number, minute = 0) => new Date(2026, 11, day, hour, minute);
const hhmm = (d: Date) => `${d.getDate()} ${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`;

describe('fluidReminderTimes', () => {
  it('every hour from 08:00 to 22:00, only after "now"', () => {
    const times = fluidReminderTimes(at(2, 19, 30), { skipToday: false, days: 1 });
    expect(times.map(hhmm)).toEqual(['2 20:00', '2 21:00', '2 22:00']);
  });

  it('plans the following days in full (15 per day)', () => {
    const times = fluidReminderTimes(at(2, 23), { skipToday: false, days: 3 });
    expect(times).toHaveLength(30);
    expect(hhmm(times[0] as Date)).toBe('3 08:00');
    expect(hhmm(times.at(-1) as Date)).toBe('4 22:00');
  });

  it('skips the rest of today once the target is reached', () => {
    const times = fluidReminderTimes(at(2, 10), { skipToday: true, days: 2 });
    expect(times.every((t) => t.getDate() === 3)).toBe(true);
  });

  it('stays under the iOS limit of 64 scheduled notifications with the defaults', () => {
    expect(fluidReminderTimes(at(2, 0), { skipToday: false }).length).toBeLessThanOrEqual(64);
  });
});
