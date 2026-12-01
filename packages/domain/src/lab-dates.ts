import { localDateOf } from './day.js';
import type { LabType } from './labs.js';

/**
 * Freshness window per lab type, in calendar months (CLAUDE.md §6: parameter-specific,
 * clinician-approved; no universal period). `null` = not approved yet → freshness `unknown`.
 * TODO(K3): the nephrologist sets each value. Change only with the signed-off gate.
 */
export const LAB_FRESHNESS_MONTHS: Record<LabType, number | null> = {
  creatinine: null,
  potassium: null,
  phosphorus: null,
  albumin: null,
};

/** `unknown` is not `fresh`: callers must not treat it as current data. */
export const LAB_FRESHNESS = ['fresh', 'stale', 'unknown'] as const;
export type LabFreshness = (typeof LAB_FRESHNESS)[number];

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
 * Freshness of a lab taken on `takenOn` ('YYYY-MM-DD') on the local date of `now`.
 * The boundary day (exactly `months` ago) still counts as fresh.
 */
export function labFreshness(
  type: LabType,
  takenOn: string,
  now: Date,
  timeZone: string,
  windows: Record<LabType, number | null> = LAB_FRESHNESS_MONTHS,
): LabFreshness {
  const months = windows[type];
  if (months === null) return 'unknown';
  return takenOn < subtractMonths(localDateOf(now, timeZone), months) ? 'stale' : 'fresh';
}
