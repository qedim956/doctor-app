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
    super('Davam etmək üçün əvvəlcə parolu dəyişin');
  }
}
