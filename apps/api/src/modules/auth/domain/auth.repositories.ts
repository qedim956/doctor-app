import type { PasswordResetCode } from './password-reset-code.js';
import type { RefreshToken } from './refresh-token.js';
import type { User } from './user.js';

export const USER_REPOSITORY = Symbol('USER_REPOSITORY');
export const REFRESH_TOKEN_REPOSITORY = Symbol('REFRESH_TOKEN_REPOSITORY');
export const PASSWORD_RESET_CODE_REPOSITORY = Symbol('PASSWORD_RESET_CODE_REPOSITORY');

export interface UserRepository {
  /** Throws ConflictError if the email or patient already has an account. */
  insert(user: User): Promise<void>;
  updatePassword(user: User): Promise<void>;
  updateLanguage(user: User): Promise<void>;
  findById(id: string): Promise<User | null>;
  findByEmail(email: string): Promise<User | null>;
  findByPatientId(patientId: string): Promise<User | null>;
}

export interface RefreshTokenRepository {
  insert(token: RefreshToken): Promise<void>;
  findByHash(tokenHash: string): Promise<RefreshToken | null>;
  /**
   * Atomically mark `old` as replaced by `next` and insert `next`.
   * Returns false if `old` was no longer active (a concurrent refresh won): treat as reuse.
   */
  rotate(old: RefreshToken, next: RefreshToken, now: Date): Promise<boolean>;
  revokeFamily(familyId: string, now: Date): Promise<void>;
  /** Logout everywhere, e.g. after a password change or reset. */
  revokeAllForUser(userId: string, now: Date): Promise<void>;
}

export interface PasswordResetCodeRepository {
  insert(code: PasswordResetCode): Promise<void>;
  /** Only the newest code counts; older ones are ignored. */
  findLatestForUser(userId: string): Promise<PasswordResetCode | null>;
  update(code: PasswordResetCode): Promise<void>;
}
