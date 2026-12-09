import { z } from 'zod';
import { msg } from './text.js';

/** Technical limit for one note, not a clinical rule. */
export const CLINICAL_NOTE_MAX_LENGTH = 4000;

/** CLAUDE.md §13: a doctor's note about a patient. Visible to doctors only (for now). */
export const createClinicalNoteSchema = z.object({
  text: z
    .string()
    .trim()
    .min(1, msg('note_empty'))
    .max(CLINICAL_NOTE_MAX_LENGTH, msg('note_max', { max: CLINICAL_NOTE_MAX_LENGTH })),
});
export type CreateClinicalNoteInput = z.infer<typeof createClinicalNoteSchema>;
