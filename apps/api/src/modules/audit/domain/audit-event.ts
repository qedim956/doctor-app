import { randomUUID } from 'node:crypto';

export const AUDIT_OUTCOMES = ['success', 'failure', 'denied'] as const;
export type AuditOutcome = (typeof AUDIT_OUTCOMES)[number];

/**
 * One audit record (CLAUDE.md §19). Insert only. Holds identifiers and the outcome, never
 * request bodies or medical values (data minimization).
 */
export type AuditEvent = {
  id: string;
  at: Date;
  actorUserId: string | null;
  actorRole: string | null;
  /** `<resource>.<verb>`, or `access.denied` from the guard. */
  action: string;
  patientId: string | null;
  outcome: AuditOutcome;
  statusCode: number | null;
  /** Route pattern, e.g. `GET /patients/:patientId/labs` (ids are not in it). */
  route: string;
};

export function newAuditEvent(input: Omit<AuditEvent, 'id' | 'at'>, now: Date): AuditEvent {
  return { id: randomUUID(), at: now, ...input };
}

export const AUDIT_REPOSITORY = Symbol('AUDIT_REPOSITORY');

export interface AuditRepository {
  insert(event: AuditEvent): Promise<void>;
}
