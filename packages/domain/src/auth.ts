// Auth constants shared by API, mobile and panel. Technical/security values, not clinical.

export const USER_ROLES = ['doctor', 'patient'] as const;
export type UserRole = (typeof USER_ROLES)[number];

/** NIST SP 800-63B: at least 8 characters, allow long passphrases. */
export const PASSWORD_MIN_LENGTH = 8;
/** Upper bound so a huge input can't make hashing expensive. */
export const PASSWORD_MAX_LENGTH = 128;

/** Password reset: numeric code sent by email. */
export const RESET_CODE_LENGTH = 6;
