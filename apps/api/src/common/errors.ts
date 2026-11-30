export class DomainError extends Error {}
export class NotFoundError extends DomainError {}
/** Not authenticated / bad credentials → 401 (mapped in step 3). */
export class UnauthorizedError extends DomainError {}
/** Authenticated but not allowed → 403. */
export class ForbiddenError extends DomainError {}
/** Unique conflict, e.g. email already used → 409. */
export class ConflictError extends DomainError {}
