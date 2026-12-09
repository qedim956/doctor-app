import { z } from 'zod';
import { msg } from './text.js';

const NAME_PATTERN = /^[\p{L}\s'-]+$/u;

export const createPatientSchema = z.object({
  fullName: z
    .string()
    .trim()
    .min(2, msg('name_min', { min: 2 }))
    .max(200)
    .regex(NAME_PATTERN, msg('name_letters')),
  birthDate: z.iso.date(),
  sex: z.enum(['male', 'female']),
});

export type CreatePatientInput = z.infer<typeof createPatientSchema>;