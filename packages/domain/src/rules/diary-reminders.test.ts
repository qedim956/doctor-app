import { describe, expect, it } from 'vitest';
import { diaryReminderTimes } from './diary-reminders.js';

describe('diaryReminderTimes', () => {
  it('includes today while the evening time is ahead', () => {
    const t = diaryReminderTimes(new Date(2026, 11, 6, 10, 0), 3, 20);
    expect(t.map((d) => [d.getDate(), d.getHours()])).toEqual([[6, 20], [7, 20], [8, 20]]);
  });
  it('starts tomorrow once the evening time has passed', () => {
    const t = diaryReminderTimes(new Date(2026, 11, 6, 21, 0), 3, 20);
    expect(t.map((d) => d.getDate())).toEqual([7, 8, 9]);
  });
  it('crosses the month end', () => {
    const t = diaryReminderTimes(new Date(2026, 11, 31, 21, 0), 2, 20);
    expect(t.map((d) => [d.getMonth(), d.getDate()])).toEqual([[0, 1], [0, 2]]);
  });
});
