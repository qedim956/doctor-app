import { randomUUID } from 'node:crypto';
import type { AssessmentKind, ParsedAssessmentInput, SgaRating } from '@clinic/domain';

/** CLAUDE.md §15: a clinician's assessment (SGA, fluid status, nutrition screening). Insert only. */
export type Assessment = {
  id: string;
  patientId: string;
  kind: AssessmentKind;
  /** Local calendar date (YYYY-MM-DD). */
  assessedOn: string;
  /** SGA only: entered by the clinician, never calculated. */
  sgaRating: SgaRating | null;
  /** Fluid assessment only. */
  stable: boolean | null;
  note: string | null;
  recordedBy: string;
  createdAt: Date;
};

export function newAssessment(patientId: string, input: ParsedAssessmentInput, recordedBy: string, now: Date): Assessment {
  return {
    id: randomUUID(),
    patientId,
    kind: input.kind,
    assessedOn: input.assessedOn,
    sgaRating: input.sgaRating ?? null,
    stable: input.stable ?? null,
    note: input.note?.trim() || null,
    recordedBy,
    createdAt: now,
  };
}

export const ASSESSMENT_REPOSITORY = Symbol('ASSESSMENT_REPOSITORY');

export interface AssessmentRepository {
  insert(a: Assessment): Promise<void>;
  /** Newest first. */
  listByPatient(patientId: string): Promise<Assessment[]>;
}
