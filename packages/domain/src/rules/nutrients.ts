import type { StopState } from '../safety.js';
import {
  answerMatches,
  type CkdStage,
  describeRule,
  type Governance,
  matchPopulation,
  type NutritionGuidelines,
  type PatientPopulation,
  ruleRuns,
  type RuleSource,
} from './guidelines.js';
import { msg } from '../text.js';

// Daily nutrient targets per patient from the versioned clinical reference (CLAUDE.md §7, §8).
// The numbers live in apps/api/content/rules/nutrition-guidelines.v*.json; this file only applies them.
// Never averaged or added across diseases: different values for one nutrient → the doctor decides.

/** From the latest fresh lab vs the patient's own laboratory reference range, or the approximate answer. */
export type LabSignal = 'high' | 'not_high' | 'unknown';

export type NutrientContext = {
  profiles: string[];
  stops: Array<{ status: StopState }>;
  diagnosesAnswered: boolean;
  ckdStage: CkdStage | null;
  stoneType: string | null;
  /** Doctor's individual targets per kg of the weight basis (always first, CLAUDE.md §25 conflict resolution). */
  individualTargets?: Partial<Record<'protein' | 'energy', { min: number; max: number }>>;
  /** Kidney transplant: the phase the doctor set; null = not set. */
  transplantPhase?: TransplantPhase | null;
  /** Stone findings the doctor confirmed (24-h urine, conditions). */
  stoneFindings?: readonly string[];
  /** Intake answer values by field (rules with `requireAnswers` / `excludeAnswers`). */
  answers?: Readonly<Record<string, unknown>>;
  /** Glomerular disease: protein/creatinine ratio (fresh lab, mg/g) or the approximate answer. */
  proteinuria?: { pcrMgPerG: number | null; approximate: 'nephrotic' | 'not_nephrotic' | null };
  heightCm: number | null;
  weightKg: number | null;
  /** Hemodialysis: the clinician's target (dry) weight in effect today. */
  dryWeightKg: number | null;
  labs: { potassium: LabSignal; phosphorus: LabSignal };
  /** Latest fresh albumin below the laboratory's own lower limit (false when missing, stale or no range). */
  albuminLow?: boolean;
  /** Clinician's individual daily limits (mg). */
  prescriptions: { potassium: number | null; phosphorus: number | null };
  /** Development only: also run rules that await approval (CLAUDE.md §7). */
  allowUnapproved: boolean;
};

export const TRANSPLANT_PHASES = ['early', 'stable', 'dysfunction', 'unknown'] as const;
export type TransplantPhase = (typeof TRANSPLANT_PHASES)[number];

export type TargetNutrient =
  | 'sodium'
  | 'protein'
  | 'animal_protein'
  | 'energy'
  | 'calcium'
  | 'potassium'
  | 'phosphorus'
  | 'carbohydrate'
  | 'fiber';

export type NutrientTarget = {
  nutrient: TargetNutrient;
  /** ready: numbers apply · prescribed: the clinician's limit · monitoring: intake is tracked, no limit ·
   *  info: guidance, never enforced · requires_clinician_review / incomplete_data: no number. */
  status: 'ready' | 'prescribed' | 'monitoring' | 'info' | 'requires_clinician_review' | 'incomplete_data';
  min: number | null;
  max: number | null;
  unit: 'mg' | 'g' | 'kcal';
  /** e.g. "1.0–1.2 q/kq × 70 kq (quru çəki)". */
  basis: string | null;
  /** lab_high: the latest lab is above the patient's laboratory range → "talk to your doctor". */
  alert: 'lab_high' | null;
  /** Stored alternatives for the clinician (never the default). */
  alternatives: Array<{
    kind: 'alternative' | 'prescription_only' | 'reference';
    min: number;
    max: number;
    basis: string;
    source: RuleSource;
    /** Prescription-only ranges: the rule and its range per kg, so the doctor can prescribe it as it is. */
    ruleId?: string;
    perKg?: { min: number; max: number };
    requiresKetoAnalogues?: boolean;
  }>;
  ruleIds: string[];
  sources: RuleSource[];
  reason: string | null;
};

export type WeightBasis = { kg: number; kind: 'dry' | 'actual' | 'ideal_bmi'; label: string; source: RuleSource };

export type NutrientTargets =
  | { status: 'ready'; weight: WeightBasis | null; targets: NutrientTarget[] }
  | { status: 'incomplete_data' | StopState; weight: null; targets: [] };

/** Unit conversion (mg → g), not a clinical value. */
const MG_PER_G = 1e3;
const round = (n: number, d = 0) => Math.round(n * 10 ** d) / 10 ** d;
const fmt = (min: number, max: number) => (min === max ? `${min}` : `${min}–${max}`);

/** HD: the clinician's target (dry) weight. Others: actual weight, capped at the weight for the ideal BMI. */
export function weightBasis(g: NutritionGuidelines, ctx: NutrientContext): WeightBasis | null {
  const source = describeRule(g.sources, g.weightBasis.governance);
  if (ctx.profiles.includes('hemodialysis')) {
    return ctx.dryWeightKg ? { kg: ctx.dryWeightKg, kind: 'dry', label: msg('weight_dry'), source } : null;
  }
  if (!ctx.weightKg || !ctx.heightCm) return null;
  const h = ctx.heightCm / 100;
  const ideal = g.weightBasis.idealBmi;
  if (ctx.weightKg / (h * h) >= ideal) {
    return { kg: round(ideal * h * h, 1), kind: 'ideal_bmi', label: msg('weight_ideal_bmi', { bmi: ideal }), source };
  }
  return { kg: ctx.weightKg, kind: 'actual', label: msg('weight_actual'), source };
}

const base = (nutrient: TargetNutrient, unit: NutrientTarget['unit']): NutrientTarget => ({
  nutrient,
  status: 'ready',
  min: null,
  max: null,
  unit,
  basis: null,
  alert: null,
  alternatives: [],
  ruleIds: [],
  sources: [],
  reason: null,
});

type PopulationRule = { governance: Governance; profiles: string[]; ckdStages: CkdStage[] | null; excludeProfiles: string[]; excludeCkdStages: CkdStage[]; requireProfiles?: string[] };

const REASON = {
  stage: msg('missing_stage'),
  weight: msg('missing_weight'),
  dryWeight: msg('missing_dry_weight'),
  conflict: msg('reason_conflict'),
  uncovered: msg('reason_uncovered'),
  stoneType: msg('missing_stone_type'),
} as const;

export function computeNutrientTargets(g: NutritionGuidelines, ctx: NutrientContext): NutrientTargets {
  const stop = ctx.stops[0];
  if (stop) return { status: stop.status, weight: null, targets: [] };
  if (!ctx.diagnosesAnswered) return { status: 'incomplete_data', weight: null, targets: [] };

  const pop: PatientPopulation = { profiles: ctx.profiles, ckdStage: ctx.ckdStage, answers: ctx.answers };
  const has = (p: string) => ctx.profiles.includes(p);
  // Transplant (not on dialysis): the doctor-set phase decides (owner decisions 2026-12-14). Phase not set,
  // unknown, or graft dysfunction → no automatic targets: the doctor assesses first.
  const tx = has('transplant') && !has('hemodialysis') && g.transplant !== undefined && ruleRuns(g.transplant.governance, ctx.allowUnapproved);
  if (tx && (!ctx.transplantPhase || ctx.transplantPhase === 'unknown' || ctx.transplantPhase === 'dysfunction')) {
    return { status: 'requires_clinician_review', weight: null, targets: [] };
  }
  const ckdLike = has('ckd') || has('dkd');
  const weight = weightBasis(g, ctx);
  const src = (gov: Governance) => describeRule(g.sources, gov);
  const targets: NutrientTarget[] = [];

  /** Applicable rules; rules awaiting approval do not exist for patients (CLAUDE.md §7). */
  const select = <R extends PopulationRule>(rules: R[]) => {
    const live = rules.filter((r) => ruleRuns(r.governance, ctx.allowUnapproved));
    const results = live.map((r) => ({ r, m: matchPopulation(r, pop) }));
    return { matched: results.filter((x) => x.m === 'match').map((x) => x.r), needsStage: results.some((x) => x.m === 'needs_stage') };
  };
  const meta = (rules: PopulationRule[]) => ({ ruleIds: rules.map((r) => r.governance.id), sources: rules.map((r) => src(r.governance)) });
  const noWeight = has('hemodialysis') ? REASON.dryWeight : REASON.weight;

  /** Range per kg of the weight basis (protein, energy). */
  const perKg = <R extends PopulationRule>(nutrient: TargetNutrient, unit: NutrientTarget['unit'], rules: R[], range: (r: R) => { min: number; max: number }, unitLabel: 'basis_kcal_per_kg' | 'basis_g_per_kg') => {
    const { matched, needsStage } = select(rules);
    const t = { ...base(nutrient, unit), ...meta(matched) };
    // The doctor's individual target comes first.
    const own = nutrient === 'protein' || nutrient === 'energy' ? ctx.individualTargets?.[nutrient] : undefined;
    if (own) {
      if (!weight) return targets.push({ ...base(nutrient, unit), status: 'incomplete_data', reason: noWeight });
      return targets.push({ ...base(nutrient, unit), status: 'prescribed', min: round(own.min * weight.kg), max: round(own.max * weight.kg), basis: msg('basis_doctor_individual', { range: fmt(own.min, own.max), kg: weight.kg }) });
    }
    // Transplant: no universal protein target (KDOQI 2020 has none; owner 2026-12-14): only the doctor's.
    if (tx && nutrient === 'protein') return targets.push({ ...base(nutrient, unit), status: 'requires_clinician_review', reason: msg('reason_tx_individual') });
    if (needsStage) return targets.push({ ...t, status: 'incomplete_data', reason: REASON.stage });
    if (matched.length === 0) {
      if (ckdLike) targets.push({ ...t, status: 'requires_clinician_review', reason: REASON.uncovered });
      else if (tx) targets.push({ ...t, status: 'requires_clinician_review', reason: msg('reason_tx_individual') });
      return;
    }
    if (new Set(matched.map((r) => JSON.stringify(range(r)))).size > 1) return targets.push({ ...t, status: 'requires_clinician_review', reason: REASON.conflict });
    if (!weight) return targets.push({ ...t, status: 'incomplete_data', reason: noWeight });
    const r = matched[0]!;
    const { min, max } = range(r);
    targets.push({ ...t, min: round(min * weight.kg), max: round(max * weight.kg), basis: msg(unitLabel, { range: fmt(min, max), kg: weight.kg, weight: weight.label }) });
    return;
  };

  // Energy: a range; the exact value is chosen by the clinician (age, sex, activity, body composition, weight goal).
  perKg('energy', 'kcal', g.energy, (r) => r.kcalPerKg, 'basis_kcal_per_kg');

  // Protein, with stored alternatives for the clinician.
  perKg('protein', 'g', g.protein, (r) => r.perKg, 'basis_g_per_kg');
  const protein = targets.find((t) => t.nutrient === 'protein');
  if (protein?.status === 'ready' && weight) {
    const r = g.protein.find((x) => x.governance.id === protein.ruleIds[0]);
    const ranges = [
      ...(r?.alternativeRange ? [['alternative', r.alternativeRange] as const] : []),
      ...(r?.prescriptionOnlyRange ?? []).map((p) => ['prescription_only', p] as const),
    ];
    const gnMin = has('glomerular') && g.glomerular && ruleRuns(g.glomerular.minProteinPerKg.governance, ctx.allowUnapproved) ? g.glomerular.minProteinPerKg.perKg : null;
    for (const [kind, alt] of ranges) {
      if (!ruleRuns(alt.governance, ctx.allowUnapproved)) continue;
      // Glomerular disease: no alternative below the safe minimum (KDIGO 2021 PP 1.14.3).
      if (gnMin !== null && alt.perKg.min < gnMin) continue;
      protein.alternatives.push({
        kind,
        min: round(alt.perKg.min * weight.kg),
        max: round(alt.perKg.max * weight.kg),
        basis: msg('basis_g_per_kg_plain', { range: fmt(alt.perKg.min, alt.perKg.max), kg: weight.kg }),
        source: src(alt.governance),
        ...(kind === 'prescription_only'
          ? { ruleId: alt.governance.id, perKg: alt.perKg, requiresKetoAnalogues: 'requiresKetoAnalogues' in alt && alt.requiresKetoAnalogues === true }
          : {}),
      });
    }
  }

  // Low albumin: protein moves to the upper end of the approved range (owner decision 2026-12-13); a single value stays.
  const albuminRule = g.proteinAlbuminLow;
  if (protein?.status === 'ready' && ctx.albuminLow && albuminRule && ruleRuns(albuminRule.governance, ctx.allowUnapproved) && protein.max !== null && protein.min !== protein.max) {
    protein.min = protein.max;
    protein.ruleIds.push(albuminRule.governance.id);
    protein.sources.push(src(albuminRule.governance));
    protein.reason = msg('reason_albumin_low');
  }

  // Glomerular disease (KDIGO 2021 Ch. 1, owner decisions 2026-12-19); not on dialysis or after a transplant.
  if (has('glomerular') && !has('hemodialysis') && !tx && g.glomerular && ruleRuns(g.glomerular.governance, ctx.allowUnapproved)) {
    const G = g.glomerular;
    const lowGfr = ctx.ckdStage === null ? null : G.lowGfrStages.includes(ctx.ckdStage);
    const pr = ctx.proteinuria;
    const nephrotic = pr?.pcrMgPerG != null ? pr.pcrMgPerG >= G.nephroticPcrMgPerG : pr?.approximate ? pr.approximate === 'nephrotic' : null;
    const bmi = ctx.heightCm && ctx.weightKg ? ctx.weightKg / (ctx.heightCm / 100) ** 2 : null;
    // Merge with a target from another module: never averaged; different numbers → the doctor (CLAUDE.md §25).
    const place = (t: NutrientTarget) => {
      const i = targets.findIndex((x) => x.nutrient === t.nutrient);
      if (i < 0) return void targets.push(t);
      const cur = targets[i]!;
      if (cur.status === 'prescribed') return;
      const both = { ruleIds: [...cur.ruleIds, ...t.ruleIds], sources: [...cur.sources, ...t.sources] };
      if (cur.status === 'ready' && t.status === 'ready') {
        targets[i] = cur.min === t.min && cur.max === t.max ? { ...cur, ...both } : { ...base(t.nutrient, t.unit), ...both, status: 'requires_clinician_review', reason: REASON.conflict };
      } else if (cur.status === 'ready') targets[i] = t;
    };
    const ruleMeta = (gov: Governance) => ({ ruleIds: [gov.id], sources: [src(gov)] });

    // Protein: nephrotic range by PCR; otherwise the CKD stage rules (owner: option A).
    {
      const t = base('protein', 'g');
      if (nephrotic === null) place({ ...t, ...ruleMeta(G.nephroticProtein.governance), status: 'incomplete_data', reason: msg('missing_pcr') });
      else if (lowGfr === null) place({ ...t, ...ruleMeta(G.nephroticProtein.governance), status: 'incomplete_data', reason: REASON.stage });
      else if (!weight) place({ ...t, status: 'incomplete_data', reason: noWeight });
      else if (nephrotic) {
        const rule = lowGfr ? G.lowGfrProtein : G.nephroticProtein;
        // The measured loss is added only from an exact ratio (g/g ≈ g/day), never from a range answer.
        const add = !lowGfr && pr?.pcrMgPerG != null ? round(Math.min(pr.pcrMgPerG / MG_PER_G, G.nephroticProtein.addBackMaxG), 1) : 0;
        if (!ruleRuns(rule.governance, ctx.allowUnapproved)) place({ ...t, status: 'requires_clinician_review', reason: REASON.uncovered });
        else {
          place({
            ...t,
            ...ruleMeta(rule.governance),
            min: round(rule.perKg.min * weight.kg + add),
            max: round(rule.perKg.max * weight.kg + add),
            basis: msg(add > 0 ? 'basis_gn_protein_loss' : 'basis_g_per_kg_plain', { range: fmt(rule.perKg.min, rule.perKg.max), kg: weight.kg, add }),
          });
        }
      } else {
        const simulated: PatientPopulation = { ...pop, profiles: [...ctx.profiles, 'ckd', ...(has('diabetes') ? ['dkd'] : [])] };
        const live = g.protein.filter((r) => ruleRuns(r.governance, ctx.allowUnapproved) && matchPopulation(r, simulated) === 'match');
        if (live.length === 0) place({ ...t, status: 'requires_clinician_review', reason: REASON.uncovered });
        else if (new Set(live.map((r) => JSON.stringify(r.perKg))).size > 1) place({ ...t, ...meta(live), status: 'requires_clinician_review', reason: REASON.conflict });
        else {
          const r = live[0]!;
          place({ ...t, ...meta([r]), min: round(r.perKg.min * weight.kg), max: round(r.perKg.max * weight.kg), basis: msg('basis_g_per_kg_plain', { range: fmt(r.perKg.min, r.perKg.max), kg: weight.kg }) });
        }
      }
    }

    // Energy: 35 kcal/kg (eGFR < 60: 30–35); BMI ≥ the obesity limit: the reduced range on the capped weight.
    {
      const t = base('energy', 'kcal');
      const obese = bmi !== null && bmi >= G.obesity.bmiAtLeast && ruleRuns(G.obesity.governance, ctx.allowUnapproved);
      if (!weight) place({ ...t, status: 'incomplete_data', reason: noWeight });
      else if (!obese && lowGfr === null) place({ ...t, ...ruleMeta(G.energy.governance), status: 'incomplete_data', reason: REASON.stage });
      else if (!ruleRuns(G.energy.governance, ctx.allowUnapproved) && !obese) place({ ...t, status: 'requires_clinician_review', reason: REASON.uncovered });
      else {
        const gov = obese ? G.obesity.governance : G.energy.governance;
        const r = obese ? G.obesity.kcalPerKg : lowGfr ? G.energy.lowGfrKcalPerKg : G.energy.kcalPerKg;
        place({ ...t, ...ruleMeta(gov), min: round(r.min * weight.kg), max: round(r.max * weight.kg), basis: msg('basis_kcal_per_kg', { range: fmt(r.min, r.max), kg: weight.kg, weight: weight.label }) });
      }
    }
  }

  // Early post-transplant: protein and energy only from the doctor; the literature orientation is shown, never enforced.
  if (tx && ctx.transplantPhase === 'early' && g.transplant) {
    const ref = g.transplant.earlyReference;
    for (const n of ['protein', 'energy'] as const) {
      const i = targets.findIndex((x) => x.nutrient === n);
      if (i >= 0 && targets[i]!.status === 'prescribed') continue;
      const range = n === 'protein' ? ref.proteinPerKg : ref.energyKcalPerKg;
      const t: NutrientTarget = { ...base(n, n === 'protein' ? 'g' : 'kcal'), status: 'requires_clinician_review', reason: msg('reason_tx_early_individual') };
      if (weight && ruleRuns(ref.governance, ctx.allowUnapproved)) {
        t.alternatives.push({ kind: 'reference', min: round(range.min * weight.kg), max: round(range.max * weight.kg), basis: msg('basis_g_per_kg_plain', { range: fmt(range.min, range.max), kg: weight.kg }), source: src(ref.governance) });
      }
      if (i >= 0) targets[i] = t;
      else targets.push(t);
    }
  }

  // Animal protein (stones): guidance; the maximum is checked in menus only where a rule for the
  // patient's own stone type says so (enforceMax), and never with a kidney profile (the kidney rule decides).
  {
    const found = (r: { requireFindings?: readonly string[] }) => !r.requireFindings || r.requireFindings.some((f) => ctx.stoneFindings?.includes(f));
    const matched = select(g.animalProtein).matched.filter(found);
    const stone = ctx.stoneType;
    const specific = stone === null ? undefined : matched.find((r) => r.stoneTypes?.includes(stone));
    const r = specific ?? matched.find((r) => r.stoneTypes === null || (ctx.stoneType === null && !r.enforceMax));
    if (r) {
      const kidney = has('ckd') || has('dkd') || has('hemodialysis') || has('transplant');
      const enforced = r.enforceMax && !kidney && weight !== null;
      targets.push({
        ...base('animal_protein', 'g'),
        ...meta([r]),
        status: enforced ? 'ready' : 'info',
        min: enforced ? null : weight ? round(r.perKg.min * weight.kg) : null,
        max: weight ? round(r.perKg.max * weight.kg) : null,
        basis: weight ? msg('basis_g_per_kg_plain', { range: fmt(r.perKg.min, r.perKg.max), kg: weight.kg }) : null,
        reason: kidney ? msg('reason_stones_with_ckd') : enforced ? null : msg('reason_stone_type_decides'),
      });
    }
  }

  // Sodium: fixed maximum.
  {
    const sel = select(g.sodium);
    const needsStage = sel.needsStage;
    // Stone-type rules apply only to their own type; an unknown type leaves them unresolved.
    const stoneRules = sel.matched.filter((r) => r.stoneTypes);
    const matched = sel.matched.filter((r) => !r.stoneTypes || (ctx.stoneType !== null && r.stoneTypes.includes(ctx.stoneType)));
    const t = { ...base('sodium', 'mg'), ...meta(matched) };
    if (needsStage) targets.push({ ...t, status: 'incomplete_data', reason: REASON.stage });
    else if (stoneRules.length > 0 && ctx.stoneType === null) targets.push({ ...t, ...meta(stoneRules), status: 'incomplete_data', reason: REASON.stoneType });
    else if (matched.length === 0) {
      if (ckdLike) targets.push({ ...t, status: 'requires_clinician_review', reason: REASON.uncovered });
    } else if (new Set(matched.map((r) => r.maxMg)).size > 1) targets.push({ ...t, status: 'requires_clinician_review', reason: REASON.conflict });
    else {
      const link = matched.find((r) => r.fluidLink)?.fluidLink ?? null;
      targets.push({ ...t, max: matched[0]!.maxMg, reason: link });
    }
  }

  // Potassium, phosphorus: no fixed limit. Monitoring by default; the clinician's limit when given.
  for (const n of ['potassium', 'phosphorus'] as const) {
    const rule = g[n];
    if (!ruleRuns(rule.governance, ctx.allowUnapproved) || matchPopulation(rule, pop) === 'no') continue;
    const t = { ...base(n, 'mg'), ...meta([rule]) };
    const limit = ctx.prescriptions[n];
    const high = ctx.labs[n] === 'high';
    if (limit !== null) targets.push({ ...t, status: 'prescribed', max: limit, basis: msg('basis_doctor_limit'), alert: high ? 'lab_high' : null });
    else {
      targets.push({
        ...t,
        status: 'monitoring',
        alert: high ? 'lab_high' : null,
        reason: high ? msg('reason_lab_high') : msg('reason_tracked'),
      });
    }
  }

  // Calcium: total elemental calcium range by population (CKD stage, stone type).
  {
    const { matched, needsStage } = select(g.calcium);
    const stoneRules = matched.filter((r) => r.stoneTypes !== null);
    const known = matched.filter((r) => r.stoneTypes === null || (ctx.stoneType !== null && r.stoneTypes.includes(ctx.stoneType)));
    const t = { ...base('calcium', 'mg'), ...meta(known) };
    if (needsStage) targets.push({ ...t, status: 'incomplete_data', reason: REASON.stage });
    else if (stoneRules.length > 0 && ctx.stoneType === null) targets.push({ ...t, ...meta(stoneRules), status: 'incomplete_data', reason: REASON.stoneType });
    else if (known.length > 1 && new Set(known.map((r) => JSON.stringify(r.mg))).size > 1) targets.push({ ...t, status: 'requires_clinician_review', reason: REASON.conflict });
    else if (known[0]) targets.push({ ...t, min: known[0].mg.min, max: known[0].mg.max });
  }

  // Fiber: information only.
  if (ruleRuns(g.fiber.governance, ctx.allowUnapproved) && matchPopulation(g.fiber, pop) === 'match') {
    targets.push({ ...base('fiber', 'g'), ...meta([g.fiber]), status: 'info', min: g.fiber.g.min, max: g.fiber.g.max });
  }

  // Carbohydrate (diabetes): monitoring and individual distribution, no universal target.
  if (ruleRuns(g.carbohydrate.governance, ctx.allowUnapproved) && matchPopulation(g.carbohydrate, pop) === 'match') {
    targets.push({
      ...base('carbohydrate', 'g'),
      ...meta([g.carbohydrate]),
      status: 'info',
      reason: msg('reason_carbs'),
    });
  }

  return { status: 'ready', weight, targets };
}

/** Lab signal from the latest fresh result vs the patient's laboratory reference range, or the approximate answer. */
export function labSignal(lab: { value: number; referenceHigh: number | null } | null, approximate: string | null): LabSignal {
  if (lab) {
    if (lab.referenceHigh === null) return approximate === 'told_high' ? 'high' : 'unknown';
    return lab.value > lab.referenceHigh ? 'high' : 'not_high';
  }
  if (approximate === 'told_high') return 'high';
  if (approximate === 'told_normal' || approximate === 'told_low') return 'not_high';
  return 'unknown';
}

export type StoneGuidance = { ruleId: string; audience: 'patient' | 'doctor'; text: string; requiresReview: boolean; source: RuleSource };
export type Guidance = StoneGuidance;

/** Guidance texts by profile (e.g. transplant food safety), filtered by the doctor-set transplant phase. */
export function profileGuidance(
  g: NutritionGuidelines,
  ctx: { profiles: readonly string[]; transplantPhase?: TransplantPhase | null; answers?: Readonly<Record<string, unknown>>; allowUnapproved: boolean },
): Guidance[] {
  return g.guidance
    .filter((r) => ruleRuns(r.governance, ctx.allowUnapproved))
    .filter((r) => r.profiles.some((p) => ctx.profiles.includes(p)))
    .filter((r) => !r.transplantPhases || (ctx.transplantPhase != null && (r.transplantPhases as readonly string[]).includes(ctx.transplantPhase)))
    .filter((r) => !r.requireAnswers || r.requireAnswers.some((c) => answerMatches(c, ctx.answers)))
    .map((r) => ({ ruleId: r.governance.id, audience: r.audience, text: r.text, requiresReview: false, source: describeRule(g.sources, r.governance) }));
}

/** Stone guidance texts for the patient's stone type (CLAUDE.md §7: approved rules only, unless the development flag). */
export function stoneGuidance(
  g: NutritionGuidelines,
  ctx: { profiles: readonly string[]; stoneType: string | null; stoneFindings?: readonly string[]; allowUnapproved: boolean },
): StoneGuidance[] {
  if (!ctx.profiles.includes('stones')) return [];
  return g.stoneGuidance
    .filter((r) => ruleRuns(r.governance, ctx.allowUnapproved))
    .filter((r) => r.stoneTypes === null || (ctx.stoneType !== null && r.stoneTypes.includes(ctx.stoneType)))
    .filter((r) => !r.requireFindings || r.requireFindings.some((f) => ctx.stoneFindings?.includes(f)))
    .map((r) => ({ ruleId: r.governance.id, audience: r.audience, text: r.text, requiresReview: r.requiresReview, source: describeRule(g.sources, r.governance) }));
}
