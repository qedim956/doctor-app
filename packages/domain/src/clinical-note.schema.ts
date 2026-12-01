import { z } from 'zod';

/** Technical limit for one note, not a clinical rule. */
export const CLINICAL_NOTE_MAX_LENGTH = 4000;

/** CLAUDE.md §13: a doctor's note about a patient. Visible to doctors only (for now). */
export const createClinicalNoteSchema = z.object({
  text: z
    .string()
    .trim()
    .min(1, 'Qeyd boş ola bilməz')
    .max(CLINICAL_NOTE_MAX_LENGTH, `Qeyd ən çox ${CLINICAL_NOTE_MAX_LENGTH} simvol ola bilər`),
});
export type CreateClinicalNoteInput = z.infer<typeof createClinicalNoteSchema>;
