// Fluid intake: technical limits only. Clinical limits (daily allowance, drink types)
// are set by the nephrologist later and are NOT here.

/** Sanity bounds for one entry, not a clinical rule (handoff §7). */
export const FLUID_AMOUNT_MIN_ML = 1;
export const FLUID_AMOUNT_MAX_ML = 2000;

/**
 * How far in the future `consumedAt` may be, to absorb phone clock skew.
 * Technical, not clinical. Values inside the tolerance are stored as-is (no clamp).
 */
export const FUTURE_TOLERANCE_MS = 5 * 60 * 1000;

/** Default "day" zone until patients get their own `timezone` field. */
export const DEFAULT_TIME_ZONE = 'Asia/Baku';
