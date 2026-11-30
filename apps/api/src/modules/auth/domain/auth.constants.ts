// Security lifetimes and limits (technical, not clinical).

const MINUTE = 60 * 1000;
const DAY = 24 * 60 * MINUTE;

/** Short-lived JWT: leaks expire fast, no DB lookup per request. */
export const ACCESS_TOKEN_TTL_MS = 15 * MINUTE;
/** Opaque, rotated on every use, stored hashed. */
export const REFRESH_TOKEN_TTL_MS = 30 * DAY;

export const RESET_CODE_TTL_MS = 30 * MINUTE;
/** After this many wrong codes the code is dead; the user must request a new one. */
export const RESET_CODE_MAX_ATTEMPTS = 5;
