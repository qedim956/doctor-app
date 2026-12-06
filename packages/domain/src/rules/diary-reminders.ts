// Local "complete your food record" reminders (UX, not a clinical rule).
// One evening reminder per day while the 3-day food record is incomplete.

export const DIARY_REMINDER_HOUR = 20;
export const DIARY_REMINDER_DAYS_AHEAD = 3;

/** Evening times (phone's local zone) from today on; today is skipped once its time has passed. */
export function diaryReminderTimes(now: Date, days = DIARY_REMINDER_DAYS_AHEAD, hour = DIARY_REMINDER_HOUR, minute = 0): Date[] {
  if (days < 0 || hour < 0 || hour > 23 || minute < 0 || minute > 59) throw new RangeError('invalid diary reminder window');
  const out: Date[] = [];
  for (let d = 0; d <= days; d++) {
    const t = new Date(now.getFullYear(), now.getMonth(), now.getDate() + d, hour, minute, 0, 0);
    if (t > now) out.push(t);
    if (out.length === days) break;
  }
  return out;
}
