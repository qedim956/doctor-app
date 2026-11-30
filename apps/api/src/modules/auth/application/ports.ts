import type { UserRole } from '@clinic/domain';

export const PASSWORD_HASHER = Symbol('PASSWORD_HASHER');
export const TOKEN_SIGNER = Symbol('TOKEN_SIGNER');
export const SECRETS = Symbol('SECRETS');
export const EMAIL_SENDER = Symbol('EMAIL_SENDER');

export interface PasswordHasher {
  hash(password: string): Promise<string>;
  verify(password: string, storedHash: string): Promise<boolean>;
}

/** What the API trusts about the caller for the lifetime of an access token. */
export type AccessClaims = {
  userId: string;
  role: UserRole;
  patientId: string | null;
  /** While true, only change-password / logout / me are allowed. */
  mustChangePassword: boolean;
};

export interface TokenSigner {
  signAccess(claims: AccessClaims, now: Date): Promise<string>;
  /** null for any invalid, tampered or expired token. */
  verifyAccess(token: string, now: Date): Promise<AccessClaims | null>;
}

/** Random secrets and their one-way hashes. */
export interface Secrets {
  newRefreshToken(): string;
  hashRefreshToken(token: string): string;
  newResetCode(): string;
  /** Bound to the user so a code is useless for another account. */
  hashResetCode(userId: string, code: string): string;
  newTemporaryPassword(): string;
}

export type Email = { to: string; subject: string; text: string };

export interface EmailSender {
  send(email: Email): Promise<void>;
}
