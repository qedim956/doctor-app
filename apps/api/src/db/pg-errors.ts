function pgCode(x: unknown): unknown {
  return typeof x === 'object' && x !== null && 'code' in x ? x.code : undefined;
}

/** Postgres unique_violation. Drizzle may wrap the driver error in `cause`. */
export function isUniqueViolation(e: unknown): boolean {
  const cause = typeof e === 'object' && e !== null && 'cause' in e ? e.cause : undefined;
  return pgCode(e) === '23505' || pgCode(cause) === '23505';
}
