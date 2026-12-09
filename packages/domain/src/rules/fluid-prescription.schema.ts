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

/** Doctor's daily limit for potassium or phosphorus (used when the latest lab is high). */
export const NUTRIENT_PRESCRIPTION_NUTRIENTS = ['potassium', 'phosphorus'] as const;
export const nutrientPrescriptionSchema = z.object({
  nutrient: z.enum(NUTRIENT_PRESCRIPTION_NUTRIENTS),
  /** Technical sanity bounds, not clinical values. */
  maxMg: z.number().int('Tam ədəd (mq)').min(100, 'Ən azı 100 mq').max(10000, 'Ən çox 10000 mq'),
});
export type NutrientPrescriptionInput = z.infer<typeof nutrientPrescriptionSchema>;
