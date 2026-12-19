import { randomUUID } from 'node:crypto';
import type { ConsentKind } from '@clinic/domain';

/** CLAUDE.md §15 `patient_consents`: every grant and withdrawal is a new row (insert only). */
export type ConsentRecord = {
  id: string;
  patientId: string;
  kind: ConsentKind;
  documentVersion: number;
  granted: boolean;
  userId: string;
  createdAt: Date;
};

export function newConsentRecord(input: Omit<ConsentRecord, 'id' | 'createdAt'>, now: Date): ConsentRecord {
  return { id: randomUUID(), ...input, createdAt: now };
}

export const CONSENT_REPOSITORY = Symbol('CONSENT_REPOSITORY');
export const CONSENT_DOCUMENTS = Symbol('CONSENT_DOCUMENTS');

export interface ConsentRepository {
  insert(record: ConsentRecord): Promise<void>;
  /** Newest record per kind. */
  latest(patientId: string): Promise<ConsentRecord[]>;
}
