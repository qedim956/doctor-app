import { localDateOf } from './day.js';
import type { LabType } from './labs.js';

/**
 * Freshness window per lab type, in calendar months (CLAUDE.md §6: kept per parameter).
 * Gate K3, product owner decision 2026-12-01: "a lab is current for at most 3 months",
 * applied to every type. A new lab type must get its own explicit value; `null` → `unknown`.
 */
export const LAB_FRESHNESS_MONTHS: Record<LabType, number | null> = {
  creatinine: 3,
  potassium: 3,
  phosphorus: 3,
  albumin: 3,
  urea: 3,
  sodium: 3,
  calcium: 3,
  bicarbonate: 3,
  hemoglobin: 3,
  hba1c: 3,
  fasting_glucose: 3,
  uacr: 3,
  pcr: 3,
  total_cholesterol: 3,
  ldl_cholesterol: 3,
  hdl_cholesterol: 3,
  triglycerides: 3,
  uric_acid: 3,
  pth: 3,
  wbc: 3,
  platelets: 3,
  neutrophils: 3,
  lymphocytes: 3,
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
