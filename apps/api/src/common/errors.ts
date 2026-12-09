import { msg } from '@clinic/domain';

/** Message: a `msg()` token (localized per request by DomainErrorFilter) or plain text. */
export class DomainError extends Error {
  /** Optional machine-readable code for clients (e.g. PASSWORD_CHANGE_REQUIRED). */
  readonly code?: string;
  /** Optional per-field problems, same shape as validation errors: { field, message }[]. */
  readonly errors?: Array<{ field: string; message: string }>;
}
export class NotFoundError extends DomainError {}
/** Not authenticated / bad credentials → 401. */
export class UnauthorizedError extends DomainError {}
/** Authenticated but not allowed → 403. */
export class ForbiddenError extends DomainError {}
/** Unique conflict, e.g. email already used → 409. */
export class ConflictError extends DomainError {}

/** Temporary password still in use: only change-password, me and logout are allowed. */
export class PasswordChangeRequiredError extends ForbiddenError {
  override readonly code = 'PASSWORD_CHANGE_REQUIRED';
  constructor() {
    super(msg('password_change_required'));
  }
}

/** Request body or query failed its shared Zod schema → 400 with per-field problems. */
export class ValidationError extends DomainError {
  override readonly code = 'VALIDATION_FAILED';
  override readonly errors: Array<{ field: string; message: string }>;
  constructor(problems: Array<{ field: string; message: string }>) {
    super('Validation failed');
    this.errors = problems;
  }
}
