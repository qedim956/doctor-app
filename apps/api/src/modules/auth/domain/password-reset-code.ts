import { randomUUID } from 'node:crypto';
import { DomainError } from '../../../common/errors.js';
import { RESET_CODE_MAX_ATTEMPTS, RESET_CODE_TTL_MS } from './auth.constants.js';

type PasswordResetCodeProps = {
  id: string;
  userId: string;
  codeHash: string; // the 6-digit code itself is only in the email
  createdAt: Date;
  expiresAt: Date;
  usedAt: Date | null;
  failedAttempts: number;
};

export type ResetCodeStatus = 'usable' | 'expired' | 'used' | 'locked';

export class PasswordResetCode {
  private constructor(private readonly props: PasswordResetCodeProps) {}

  static issue(input: { userId: string; codeHash: string }, now: Date): PasswordResetCode {
    if (input.codeHash.length === 0) throw new DomainError('Kod hash-i boşdur');
    return new PasswordResetCode({
      id: randomUUID(),
      userId: input.userId,
      codeHash: input.codeHash,
      createdAt: now,
      expiresAt: new Date(now.getTime() + RESET_CODE_TTL_MS),
      usedAt: null,
      failedAttempts: 0,
    });
  }

  static restore(props: PasswordResetCodeProps): PasswordResetCode {
    return new PasswordResetCode(props);
  }

  status(now: Date): ResetCodeStatus {
    if (this.props.usedAt !== null) return 'used';
    if (this.props.failedAttempts >= RESET_CODE_MAX_ATTEMPTS) return 'locked';
    if (now.getTime() >= this.props.expiresAt.getTime()) return 'expired';
    return 'usable';
  }

  withFailedAttempt(): PasswordResetCode {
    return new PasswordResetCode({ ...this.props, failedAttempts: this.props.failedAttempts + 1 });
  }

  markUsed(now: Date): PasswordResetCode {
    if (this.status(now) !== 'usable') throw new DomainError('Kod artıq istifadə oluna bilməz');
    return new PasswordResetCode({ ...this.props, usedAt: now });
  }

  get id() {
    return this.props.id;
  }
  get userId() {
    return this.props.userId;
  }
  get codeHash() {
    return this.props.codeHash;
  }

  toSnapshot(): PasswordResetCodeProps {
    return { ...this.props };
  }
}
