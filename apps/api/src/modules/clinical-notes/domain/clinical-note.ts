import { randomUUID } from 'node:crypto';

/** CLAUDE.md §13 clinical note. Insert only: a correction is a new note. */
export type ClinicalNote = { id: string; patientId: string; authorUserId: string; text: string; createdAt: Date };

export function newClinicalNote(input: { patientId: string; authorUserId: string; text: string }, now: Date): ClinicalNote {
  return { id: randomUUID(), ...input, text: input.text.trim(), createdAt: now };
}

export const CLINICAL_NOTE_REPOSITORY = Symbol('CLINICAL_NOTE_REPOSITORY');

export interface ClinicalNoteRepository {
  insert(note: ClinicalNote): Promise<void>;
  /** Newest first. */
  listByPatient(patientId: string): Promise<ClinicalNote[]>;
}
