import { z } from 'zod';
import { weightKgSchema } from './dialysis.js';

// Body weight history (CLAUDE.md §6). Insert only: a correction is a new record; the newest
// record of a day is that day's weight. On hemodialysis, session weights and the prescribed
// dry weight stay in the dialysis records (CLAUDE.md §8); this is the general body weight.

export const createWeightSchema = z.object({
  weightKg: weightKgSchema,
  measuredOn: z.iso.date(),
});
export type CreateWeightInput = z.infer<typeof createWeightSchema>;
