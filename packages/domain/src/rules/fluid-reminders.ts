// "Drink water" reminders (product settings, not clinical values).

/** Owner decision 2026-12-02: one reminder every hour. */
export const FLUID_REMINDER_INTERVAL_MIN = 60;

/**
 * Hours when reminders may be sent, device-local. Product default (the owner gave only
 * the interval); a later version can let the patient choose.
 */
export const FLUID_REMINDER_WINDOW = { startHour: 8, endHour: 22 } as const;

/** Days scheduled ahead; the app re-plans whenever it opens or a drink is logged. */
export const FLUID_REMINDER_DAYS_AHEAD = 3;

/**
 * Reminder times (device-local) from `now`: every `intervalMin` inside the window, for
 * `days` days starting today. `skipToday`: today's target is already reached.
 */
export function fluidReminderTimes(
  now: Date,
  options: {
    skipToday: boolean;
    days?: number;
    intervalMin?: number;
    startHour?: number;
    endHour?: number;
  },
): Date[] {
  const {
    skipToday,
    days = FLUID_REMINDER_DAYS_AHEAD,
    intervalMin = FLUID_REMINDER_INTERVAL_MIN,
    startHour = FLUID_REMINDER_WINDOW.startHour,
    endHour = FLUID_REMINDER_WINDOW.endHour,
  } = options;
  if (intervalMin <= 0 || endHour <= startHour) throw new RangeError('invalid reminder window');

  const out: Date[] = [];
  for (let d = skipToday ? 1 : 0; d < days; d++) {
    for (let minutes = startHour * 60; minutes <= endHour * 60; minutes += intervalMin) {
      const t = new Date(now.getFullYear(), now.getMonth(), now.getDate() + d, 0, minutes, 0, 0);
      if (t.getTime() > now.getTime()) out.push(t);
    }
  }
  return out;
}
