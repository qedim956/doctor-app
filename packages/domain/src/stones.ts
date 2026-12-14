import { z } from 'zod';
import type { Sex } from './egfr.js';
import { msg } from './text.js';

// Kidney stones: 24-hour urine panel and doctor-confirmed findings (CLAUDE.md §6 kidney stone profile).
// Insert only (medical facts). The app only SUGGESTS a finding from the approved reference limits
// (content/rules/nutrition-guidelines.v*.json `urinePanel`); a rule runs only on a finding the doctor confirmed.

/** Panel values: mmol/day unless noted (EAU Table 4.2 units); volume ml/day; pH without unit. */
export const STONE_URINE_PARAMETERS = [
  'volumeMl',
  'calciumMmol',
  'oxalateMmol',
  'uricAcidMmol',
  'citrateMmol',
  'magnesiumMmol',
  'sodiumMmol',
  'phosphateMmol',
  'cystineMmol',
  'ph',
] as const;
export type StoneUrineParameter = (typeof STONE_URINE_PARAMETERS)[number];

// Technical bounds only (typing errors), not clinical limits.
const mmol = z.number().min(0, msg('value_not_negative')).max(1000, msg('value_too_high')).nullable().default(null);

export const createStoneUrinePanelSchema = z
  .object({
    collectedOn: z.iso.date(),
    volumeMl: z.number().int().min(50, msg('value_too_low')).max(15000, msg('value_too_high')).nullable().default(null),
    calciumMmol: mmol,
    oxalateMmol: mmol,
    uricAcidMmol: mmol,
    citrateMmol: mmol,
    magnesiumMmol: mmol,
    sodiumMmol: mmol,
    phosphateMmol: mmol,
    cystineMmol: mmol,
    ph: z.number().min(3, msg('value_too_low')).max(10, msg('value_too_high')).nullable().default(null),
  })
  .refine((p) => STONE_URINE_PARAMETERS.some((k) => p[k] !== null), { message: msg('panel_empty') });
export type CreateStoneUrinePanelInput = z.input<typeof createStoneUrinePanelSchema>;
export type StoneUrinePanelValues = z.output<typeof createStoneUrinePanelSchema>;

/** Metabolic abnormalities and conditions the doctor confirms (EAU 2025 §4.4–4.8). */
export const STONE_FINDINGS = [
  'hypercalciuria',
  'hyperoxaluria',
  'hyperuricosuria',
  'hypocitraturia',
  'hypomagnesiuria',
  'high_urine_sodium',
  'enteric_hyperoxaluria',
  'primary_hyperoxaluria',
  'hyperparathyroidism',
  'renal_tubular_acidosis',
  'urinary_infection',
] as const;
export type StoneFinding = (typeof STONE_FINDINGS)[number];

export const setStoneFindingSchema = z.object({ finding: z.enum(STONE_FINDINGS), present: z.boolean() });
export type SetStoneFindingInput = z.infer<typeof setStoneFindingSchema>;

/** A reference limit from the approved content: one value, or per sex. */
export type UrinePanelThreshold = {
  finding: StoneFinding;
  parameter: Exclude<StoneUrineParameter, 'volumeMl' | 'ph'>;
  direction: 'above' | 'below';
  value: number | { female: number; male: number };
};

export type FindingSuggestion = { finding: StoneFinding; parameter: StoneUrineParameter; value: number; limit: number; direction: 'above' | 'below' };

/** Findings the panel suggests. A missing value or (for a per-sex limit) unknown sex suggests nothing. */
export function suggestStoneFindings(panel: Partial<Record<StoneUrineParameter, number | null>>, sex: Sex | null, thresholds: readonly UrinePanelThreshold[]): FindingSuggestion[] {
  const out: FindingSuggestion[] = [];
  for (const t of thresholds) {
    const v = panel[t.parameter];
    if (v === null || v === undefined) continue;
    const limit = typeof t.value === 'number' ? t.value : sex ? t.value[sex] : null;
    if (limit === null) continue;
    if (t.direction === 'above' ? v > limit : v < limit) out.push({ finding: t.finding, parameter: t.parameter, value: v, limit, direction: t.direction });
  }
  return out;
}
