import { localDateOf } from './day.js';

/**
 * A lab older than this is accepted but flagged as old (plan §12: warning, not rejection).
 * TODO(K3): the period is the nephrologist's decision (possibly per lab type); 3 months is
 * the product owner's provisional value from 2026-11-30.
 */
export const LAB_STALE_AFTER_MONTHS = 3;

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

/** True if a lab taken on `takenOn` ('YYYY-MM-DD') counts as old on the local date of `now`. */
export function isLabStale(
  takenOn: string,
  now: Date,
  timeZone: string,
  months: number = LAB_STALE_AFTER_MONTHS,
): boolean {
  return takenOn < subtractMonths(localDateOf(now, timeZone), months);
}
