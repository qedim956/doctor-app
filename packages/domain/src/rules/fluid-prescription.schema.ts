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

/** Doctor's individual protein / energy target per kg of the weight basis (first in conflict resolution). */
export const INDIVIDUAL_TARGET_NUTRIENTS = ['protein', 'energy'] as const;
/** Technical sanity bounds per kg, not clinical values. */
const PER_KG_BOUNDS = { protein: { min: 0.2, max: 3 }, energy: { min: 10, max: 60 } } as const;
export const individualTargetSchema = z
  .object({
    nutrient: z.enum(INDIVIDUAL_TARGET_NUTRIENTS),
    minPerKg: z.number().positive(msg('value_too_low')),
    maxPerKg: z.number().positive(msg('value_too_low')),
    note: z.string().trim().max(500).optional(),
    /** A prescription-only range of the approved reference, prescribed as it is (owner 2026-12-20). */
    ruleId: z.string().regex(/^[a-z0-9_.]+$/).optional(),
    /** VLPD: the doctor confirms keto-acid analogues are prescribed. */
    ketoAnalogues: z.boolean().optional(),
  })
  .superRefine((v, ctx) => {
    const b = PER_KG_BOUNDS[v.nutrient];
    for (const k of ['minPerKg', 'maxPerKg'] as const) {
      if (v[k] < b.min) ctx.addIssue({ code: 'custom', path: [k], message: msg('value_too_low') });
      if (v[k] > b.max) ctx.addIssue({ code: 'custom', path: [k], message: msg('value_too_high') });
    }
    if (v.minPerKg > v.maxPerKg) ctx.addIssue({ code: 'custom', path: ['maxPerKg'], message: msg('value_too_low') });
  });
export type IndividualTargetInput = z.infer<typeof individualTargetSchema>;

/** Kidney transplant phase, set by the doctor (owner 2026-12-14); dysfunction needs the cause / assessment. */
export const transplantPhaseSchema = z
  .object({
    phase: z.enum(['early', 'stable', 'dysfunction', 'unknown']),
    note: z.string().trim().max(1000).optional(),
  })
  .superRefine((v, ctx) => {
    if (v.phase === 'dysfunction' && !v.note) ctx.addIssue({ code: 'custom', path: ['note'], message: msg('tx_dysfunction_note') });
  });
export type TransplantPhaseInput = z.infer<typeof transplantPhaseSchema>;
