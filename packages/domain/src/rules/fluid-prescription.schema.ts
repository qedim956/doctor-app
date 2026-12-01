import { z } from 'zod';
import { FLUID_TARGET_KINDS } from './fluid.js';

/** Sanity bounds for one daily prescription (technical, not clinical). */
export const FLUID_PRESCRIPTION_MIN_ML = 100;
export const FLUID_PRESCRIPTION_MAX_ML = 6000;

/** A clinician's individual daily fluid prescription; it overrides every calculated value. */
export const fluidPrescriptionSchema = z.object({
  kind: z.enum(FLUID_TARGET_KINDS, { error: 'Növü seçin: ən azı və ya ən çox' }),
  ml: z
    .number()
    .int('Tam ədəd (ml)')
    .min(FLUID_PRESCRIPTION_MIN_ML, `Ən azı ${FLUID_PRESCRIPTION_MIN_ML} ml`)
    .max(FLUID_PRESCRIPTION_MAX_ML, `Ən çox ${FLUID_PRESCRIPTION_MAX_ML} ml`),
  note: z.string().trim().max(500).optional(),
});
export type FluidPrescriptionInput = z.infer<typeof fluidPrescriptionSchema>;
