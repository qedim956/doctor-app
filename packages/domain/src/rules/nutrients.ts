import { z } from 'zod';
import type { StopState } from '../safety.js';
import { ruleSourceSchema, type RuleSource } from './fluid.js';

// Daily nutrient targets per patient from versioned, sourced rules (CLAUDE.md §7, §8).
// The numbers live in apps/api/content/rules/nutrients.v*.json; this file only applies them.
// Never averaged; different values for one nutrient → the doctor decides.

const key = z.string().regex(/^[a-z][a-z0-9_]*(\.[a-z0-9_]+)*$/);
const perKgRule = z.strictObject({
  id: key,
  profile: key,
  excludeProfiles: z.array(key).default([]),
  minGPerKg: z.number().positive(),
  maxGPerKg: z.number().positive(),
  source: ruleSourceSchema,
});

export const nutrientRulesetSchema = z.strictObject({
  key: z.literal('nutrients'),
  version: z.number().int().positive(),
  status: z.enum(['draft', 'approved']),
  approvedBy: z.string().optional(),
  approvedAt: z.iso.date().optional(),
  note: z.string().optional(),
  sodium: z.strictObject({ maxMg: z.number().positive(), source: ruleSourceSchema }),
  protein: z.array(perKgRule),
  animalProtein: z.array(perKgRule),
  energy: z.array(
    z.strictObject({
      id: key,
      profiles: z.array(key).min(1),
      excludeProfiles: z.array(key).default([]),
      kcalPerKgByActivity: z.strictObject({ low: z.number().positive(), moderate: z.number().positive(), high: z.number().positive() }),
      source: ruleSourceSchema,
    }),
  ),
  calcium: z.array(z.strictObject({ id: key, profile: key, minMg: z.number().positive(), maxMg: z.number().positive(), source: ruleSourceSchema })),
  potassiumPhosphorus: z.strictObject({ profiles: z.array(key).min(1), source: ruleSourceSchema }),
  carbohydrateDiabetes: z.strictObject({ profile: key, source: ruleSourceSchema }),
  weightBasis: z.strictObject({ statement: z.string(), idealBmi: z.number().positive() }),
});
export type NutrientRuleset = z.infer<typeof nutrientRulesetSchema>;

export type Activity = 'low' | 'moderate' | 'high';
/** From the latest fresh lab vs its reference range, or the approximate answer. */
export type LabSignal = 'high' | 'not_high' | 'unknown';

export type NutrientContext = {
  profiles: string[];
  stops: Array<{ status: StopState }>;
  diagnosesAnswered: boolean;
  heightCm: number | null;
  weightKg: number | null;
  /** Hemodialysis: the dry weight in effect today. */
  dryWeightKg: number | null;
  activity: Activity | null;
  labs: { potassium: LabSignal; phosphorus: LabSignal };
  /** Doctor's individual daily limits (mg). */
  prescriptions: { potassium: number | null; phosphorus: number | null };
};

export type TargetNutrient = 'sodium' | 'protein' | 'animal_protein' | 'energy' | 'calcium' | 'potassium' | 'phosphorus' | 'carbohydrate';

export type NutrientTarget = {
  nutrient: TargetNutrient;
  /** ready: numbers apply · prescribed: the doctor's limit · no_limit: nothing to restrict now ·
   *  info: guidance without a number · requires_clinician_review / incomplete_data: no number. */
  status: 'ready' | 'prescribed' | 'no_limit' | 'info' | 'requires_clinician_review' | 'incomplete_data';
  min: number | null;
  max: number | null;
  unit: 'mg' | 'g' | 'kcal';
  /** e.g. "0.8 q/kq × 70 kq (faktiki çəki)". */
  basis: string | null;
  ruleIds: string[];
  sources: RuleSource[];
  reason: string | null;
};

export type WeightBasis = { kg: number; kind: 'dry' | 'actual' | 'ideal_bmi'; label: string };

export type NutrientTargets =
  | { status: 'ready'; weight: WeightBasis | null; targets: NutrientTarget[] }
  | { status: 'incomplete_data' | StopState; weight: null; targets: [] };

const round = (n: number, d = 0) => Math.round(n * 10 ** d) / 10 ** d;

/** HD: dry weight. Others: actual, or the weight at the ideal BMI when BMI is at or above it. */
export function weightBasis(ruleset: NutrientRuleset, ctx: NutrientContext): WeightBasis | null {
  if (ctx.profiles.includes('hemodialysis')) {
    return ctx.dryWeightKg ? { kg: ctx.dryWeightKg, kind: 'dry', label: 'quru çəki' } : null;
  }
  if (!ctx.weightKg || !ctx.heightCm) return null;
  const h = ctx.heightCm / 100;
  const ideal = ruleset.weightBasis.idealBmi;
  if (ctx.weightKg / (h * h) >= ideal) {
    return { kg: round(ideal * h * h, 1), kind: 'ideal_bmi', label: `BMI ${ideal}-ə görə çəki` };
  }
  return { kg: ctx.weightKg, kind: 'actual', label: 'faktiki çəki' };
}

const base = (nutrient: TargetNutrient, unit: NutrientTarget['unit']): NutrientTarget => ({
  nutrient, status: 'ready', min: null, max: null, unit, basis: null, ruleIds: [], sources: [], reason: null,
});

export function computeNutrientTargets(ruleset: NutrientRuleset, ctx: NutrientContext): NutrientTargets {
  const stop = ctx.stops[0];
  if (stop) return { status: stop.status, weight: null, targets: [] };
  if (!ctx.diagnosesAnswered) return { status: 'incomplete_data', weight: null, targets: [] };

  const has = (p: string) => ctx.profiles.includes(p);
  const weight = weightBasis(ruleset, ctx);
  const targets: NutrientTarget[] = [];

  // Sodium: everyone.
  targets.push({ ...base('sodium', 'mg'), max: ruleset.sodium.maxMg, sources: [ruleset.sodium.source] });

  // Protein and animal protein: g/kg × weight; several different rules → the doctor decides.
  const perKg = (nutrient: 'protein' | 'animal_protein', rules: NutrientRuleset['protein']) => {
    const matching = rules.filter((r) => has(r.profile) && !r.excludeProfiles.some(has));
    if (matching.length === 0) return;
    const distinct = new Set(matching.map((r) => `${r.minGPerKg}-${r.maxGPerKg}`));
    const t = { ...base(nutrient, 'g'), ruleIds: matching.map((r) => r.id), sources: matching.map((r) => r.source) };
    if (distinct.size > 1) {
      targets.push({ ...t, status: 'requires_clinician_review', reason: 'Xəstəliklər üçün fərqli zülal tövsiyələri var; həkim təyin etməlidir.' });
    } else if (!weight) {
      targets.push({ ...t, status: 'incomplete_data', reason: has('hemodialysis') ? 'Quru çəki qeyd olunmayıb.' : 'Boy və ya çəki qeyd olunmayıb.' });
    } else {
      const r = matching[0];
      if (!r) return;
      const range = r.minGPerKg === r.maxGPerKg ? `${r.minGPerKg}` : `${r.minGPerKg}–${r.maxGPerKg}`;
      targets.push({
        ...t,
        min: round(r.minGPerKg * weight.kg),
        max: round(r.maxGPerKg * weight.kg),
        basis: `${range} q/kq × ${weight.kg} kq (${weight.label})`,
      });
    }
  };
  perKg('protein', ruleset.protein);
  perKg('animal_protein', ruleset.animalProtein);

  // Energy: by questionnaire activity.
  for (const r of ruleset.energy) {
    if (!r.profiles.some(has) || r.excludeProfiles.some(has)) continue;
    const t = { ...base('energy', 'kcal'), ruleIds: [r.id], sources: [r.source] };
    if (!weight || !ctx.activity) {
      targets.push({ ...t, status: 'incomplete_data', reason: !weight ? 'Boy və ya çəki qeyd olunmayıb.' : 'Fiziki aktivlik qeyd olunmayıb.' });
    } else {
      const k = r.kcalPerKgByActivity[ctx.activity];
      const kcal = round(k * weight.kg);
      targets.push({ ...t, min: kcal, max: kcal, basis: `${k} kkal/kq × ${weight.kg} kq (${weight.label})` });
    }
    break;
  }

  // Calcium (stones).
  for (const r of ruleset.calcium) {
    if (has(r.profile)) targets.push({ ...base('calcium', 'mg'), min: r.minMg, max: r.maxMg, ruleIds: [r.id], sources: [r.source] });
  }

  // Potassium, phosphorus: lab-driven; a high value needs the doctor's limit.
  const kp = ruleset.potassiumPhosphorus;
  if (kp.profiles.some(has)) {
    for (const n of ['potassium', 'phosphorus'] as const) {
      const t = { ...base(n, 'mg'), sources: [kp.source] };
      const limit = ctx.prescriptions[n];
      const signal = ctx.labs[n];
      if (limit !== null) targets.push({ ...t, status: 'prescribed', max: limit, basis: 'həkimin təyinatı' });
      else if (signal === 'high') targets.push({ ...t, status: 'requires_clinician_review', reason: 'Son analiz yüksəkdir; gündəlik həddi həkim təyin etməlidir.' });
      else if (signal === 'not_high') targets.push({ ...t, status: 'no_limit', reason: 'Son analiz yüksək deyil; hazırda məhdudiyyət yoxdur.' });
      else targets.push({ ...t, status: 'incomplete_data', reason: 'Son 3 ayın analizi (norma aralığı ilə) yoxdur.' });
    }
  }

  // Carbohydrate (diabetes): guidance only.
  const carb = ruleset.carbohydrateDiabetes;
  if (has(carb.profile)) {
    targets.push({ ...base('carbohydrate', 'g'), status: 'info', sources: [carb.source], reason: 'Sabit hədd yoxdur; karbohidrat yeməklərə bərabər paylanır.' });
  }

  return { status: 'ready', weight, targets };
}

/** Lab signal from the latest fresh result and the patient's approximate answer. */
export function labSignal(
  lab: { value: number; referenceHigh: number | null } | null,
  approximate: string | null,
): LabSignal {
  if (lab) {
    if (lab.referenceHigh === null) return approximate === 'told_high' ? 'high' : 'unknown';
    return lab.value > lab.referenceHigh ? 'high' : 'not_high';
  }
  if (approximate === 'told_high') return 'high';
  if (approximate === 'told_normal' || approximate === 'told_low') return 'not_high';
  return 'unknown';
}
