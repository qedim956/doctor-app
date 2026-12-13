import { z } from 'zod';
import { FLUID_TARGET_KINDS } from './fluid.js';
import { msg } from '../text.js';

/** Sanity bounds for one daily prescription (technical, not clinical). */
export const FLUID_PRESCRIPTION_MIN_ML = 100;
export const FLUID_PRESCRIPTION_MAX_ML = 6000;

/** A clinician's individual daily fluid prescription; it overrides every calculated value. */
export const fluidPrescriptionSchema = z.object({
  kind: z.enum(FLUID_TARGET_KINDS, { error: msg('fluid_kind') }),
  ml: z
    .number()
    .int(msg('int_ml'))
    .min(FLUID_PRESCRIPTION_MIN_ML, msg('min_ml', { min: FLUID_PRESCRIPTION_MIN_ML }))
    .max(FLUID_PRESCRIPTION_MAX_ML, msg('max_ml', { max: FLUID_PRESCRIPTION_MAX_ML })),
  note: z.string().trim().max(500).optional(),
});
export type FluidPrescriptionInput = z.infer<typeof fluidPrescriptionSchema>;

/** Doctor's daily limit for potassium or phosphorus (used when the latest lab is high). */
export const NUTRIENT_PRESCRIPTION_NUTRIENTS = ['potassium', 'phosphorus'] as const;
export const nutrientPrescriptionSchema = z.object({
  nutrient: z.enum(NUTRIENT_PRESCRIPTION_NUTRIENTS),
  /** Technical sanity bounds, not clinical values. */
  maxMg: z.number().int(msg('int_mg')).min(100, msg('min_mg', { min: 100 })).max(10000, msg('max_mg', { max: 10000 })),
});
export type NutrientPrescriptionInput = z.infer<typeof nutrientPrescriptionSchema>;
