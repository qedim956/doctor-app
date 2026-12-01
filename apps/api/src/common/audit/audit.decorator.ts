import { SetMetadata } from '@nestjs/common';

export const AUDIT = 'audit:action';

export type AuditOptions = {
  /** Route param holding the patient id. Default `patientId`. */
  patientParam?: string;
  /** For creates: take the patient id from this field of the handler's result. */
  patientFromResult?: string;
};

export type AuditMetadata = { action: string } & AuditOptions;

/**
 * Record who did what to which patient's data (CLAUDE.md §19). Every call is logged with
 * its outcome; request bodies and medical values are never stored.
 * Action names: `<resource>.<verb>`, e.g. `labs.read`, `fluids.create`.
 */
export const Audit = (action: string, options: AuditOptions = {}) =>
  SetMetadata(AUDIT, { action, ...options } satisfies AuditMetadata);
