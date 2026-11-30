import { localDateOf } from './day.js';

/** Product rule (user decision 2026-11-30): a new lab may be at most 3 months old. Not clinical. */
export const LAB_MAX_AGE_MONTHS = 3;

/**
 * 'YYYY-MM-DD' minus `months` calendar months. If the target month is shorter,
 * the day is clamped to its last day (2026-05-31 − 3 → 2026-02-28).
 */
export function subtractMonths(date: string, months: number): string {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(date);
  if (!m) throw new RangeError(`Invalid date: ${date}`);
  const [year, month, day] = [Number(m[1]), Number(m[2]), Number(m[3])];

  const firstOfTarget = new Date(Date.UTC(year, month - 1 - months, 1));
  const y = firstOfTarget.getUTCFullYear();
  const mo = firstOfTarget.getUTCMonth();
  const lastDay = new Date(Date.UTC(y, mo + 1, 0)).getUTCDate();

  const pad = (n: number) => String(n).padStart(2, '0');
  return `${y}-${pad(mo + 1)}-${pad(Math.min(day, lastDay))}`;
}

/**
 * Allowed `takenAt` dates for a new lab, inclusive, as local dates in `timeZone`:
 * from today − LAB_MAX_AGE_MONTHS up to today.
 */
export function labDateWindow(now: Date, timeZone: string): { earliest: string; latest: string } {
  const today = localDateOf(now, timeZone);
  return { earliest: subtractMonths(today, LAB_MAX_AGE_MONTHS), latest: today };
}
