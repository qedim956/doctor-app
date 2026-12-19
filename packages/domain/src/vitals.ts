import { z } from 'zod';
import { msg } from './text.js';

// Blood pressure and blood glucose self-monitoring (CLAUDE.md §6, §12). Insert only: a
// correction is a new record. No clinical threshold here: any alert needs an approved rule.

/** Sanity bounds (technical, not clinical): reject typos, never judge a value. */
export const BP_SYSTOLIC = { min: 50, max: 300 };
export const BP_DIASTOLIC = { min: 30, max: 200 };
export const PULSE = { min: 20, max: 250 };

export const GLUCOSE_UNITS = ['mmol/L', 'mg/dL'] as const;
export type GlucoseUnit = (typeof GLUCOSE_UNITS)[number];
export const GLUCOSE_BOUNDS: Record<GlucoseUnit, { min: number; max: number }> = {
  'mmol/L': { min: 0.5, max: 50 },
  'mg/dL': { min: 9, max: 900 },
};

export const GLUCOSE_CONTEXTS = ['fasting', 'before_meal', 'after_meal', 'bedtime', 'random'] as const;
export type GlucoseContext = (typeof GLUCOSE_CONTEXTS)[number];

const int = (code: 'bp_systolic_range' | 'bp_diastolic_range' | 'pulse_range', b: { min: number; max: number }) => {
  const m = msg(code, { min: b.min, max: b.max });
  return z.number().int(m).min(b.min, m).max(b.max, m);
};

export const createBloodPressureSchema = z
  .object({
    systolic: int('bp_systolic_range', BP_SYSTOLIC),
    diastolic: int('bp_diastolic_range', BP_DIASTOLIC),
    pulse: int('pulse_range', PULSE).optional(),
    measuredAt: z.iso.datetime({ offset: true }),
  })
  .refine((v) => v.diastolic < v.systolic, { message: msg('bp_order'), path: ['diastolic'] });
export type CreateBloodPressureInput = z.infer<typeof createBloodPressureSchema>;

export const createGlucoseSchema = z
  .object({
    value: z.number().positive(msg('value_positive')),
    unit: z.enum(GLUCOSE_UNITS),
    context: z.enum(GLUCOSE_CONTEXTS),
    measuredAt: z.iso.datetime({ offset: true }),
  })
  .superRefine((v, ctx) => {
    const b = GLUCOSE_BOUNDS[v.unit];
    if (v.value < b.min || v.value > b.max) ctx.addIssue({ code: 'custom', path: ['value'], message: msg('glucose_range', { min: b.min, max: b.max, unit: v.unit }) });
  });
export type CreateGlucoseInput = z.infer<typeof createGlucoseSchema>;

/** Glucose molar mass 180.16 g/mol: 1 mmol/L = 18.016 mg/dL. Display only; the original is stored. */
export const GLUCOSE_MG_PER_MMOL = 18.016;

export function convertGlucose(value: number, from: GlucoseUnit, to: GlucoseUnit): number {
  if (from === to) return value;
  const r = from === 'mmol/L' ? value * GLUCOSE_MG_PER_MMOL : value / GLUCOSE_MG_PER_MMOL;
  return to === 'mmol/L' ? Math.round(r * 10) / 10 : Math.round(r);
}

/**
 * Home urine pH (test strip), kidney stones (owner decision 2026-12-20: record and show to the doctor;
 * no thresholds or alerts until they are approved). Technical bounds of urine pH strips, not clinical values.
 */
export const URINE_PH_BOUNDS = { min: 4.5, max: 9 } as const;
export const createUrinePhSchema = z.object({
  value: z
    .number()
    .min(URINE_PH_BOUNDS.min, msg('urine_ph_range', URINE_PH_BOUNDS))
    .max(URINE_PH_BOUNDS.max, msg('urine_ph_range', URINE_PH_BOUNDS))
    .refine((v) => Math.abs(v * 10 - Math.round(v * 10)) < 1e-9, msg('urine_ph_range', URINE_PH_BOUNDS)),
  measuredAt: z.iso.datetime({ offset: true }),
});
export type CreateUrinePhInput = z.infer<typeof createUrinePhSchema>;
