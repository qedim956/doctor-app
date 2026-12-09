import { z } from 'zod';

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

const int = (label: string, b: { min: number; max: number }) =>
  z
    .number()
    .int(`${label} tam ədəd olmalıdır`)
    .min(b.min, `${label} ən azı ${b.min} olmalıdır`)
    .max(b.max, `${label} ən çox ${b.max} ola bilər`);

export const createBloodPressureSchema = z
  .object({
    systolic: int('Yuxarı təzyiq', BP_SYSTOLIC),
    diastolic: int('Aşağı təzyiq', BP_DIASTOLIC),
    pulse: int('Nəbz', PULSE).optional(),
    measuredAt: z.iso.datetime({ offset: true }),
  })
  .refine((v) => v.diastolic < v.systolic, { message: 'Aşağı təzyiq yuxarı təzyiqdən kiçik olmalıdır', path: ['diastolic'] });
export type CreateBloodPressureInput = z.infer<typeof createBloodPressureSchema>;

export const createGlucoseSchema = z
  .object({
    value: z.number().positive('Dəyər müsbət olmalıdır'),
    unit: z.enum(GLUCOSE_UNITS),
    context: z.enum(GLUCOSE_CONTEXTS),
    measuredAt: z.iso.datetime({ offset: true }),
  })
  .superRefine((v, ctx) => {
    const b = GLUCOSE_BOUNDS[v.unit];
    if (v.value < b.min || v.value > b.max) ctx.addIssue({ code: 'custom', path: ['value'], message: `Dəyər ${b.min}–${b.max} ${v.unit} aralığında olmalıdır` });
  });
export type CreateGlucoseInput = z.infer<typeof createGlucoseSchema>;

/** Glucose molar mass 180.16 g/mol: 1 mmol/L = 18.016 mg/dL. Display only; the original is stored. */
export const GLUCOSE_MG_PER_MMOL = 18.016;

export function convertGlucose(value: number, from: GlucoseUnit, to: GlucoseUnit): number {
  if (from === to) return value;
  const r = from === 'mmol/L' ? value * GLUCOSE_MG_PER_MMOL : value / GLUCOSE_MG_PER_MMOL;
  return to === 'mmol/L' ? Math.round(r * 10) / 10 : Math.round(r);
}
