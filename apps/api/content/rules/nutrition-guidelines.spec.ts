import { existsSync, readFileSync } from 'node:fs';
import {
  allGovernance,
  computeNutrientTargets,
  type FluidPrescription,
  intakeTarget,
  type NutrientContext,
  nutritionGuidelinesSchema,
  phosphorusSourceOf,
  recommendFluid,
  remindToDrink,
  resolveFluid,
} from '@clinic/domain';

// The single clinical reference (nutrition-guidelines v1) with the real file.

const raw = readFileSync(new URL('./nutrition-guidelines.v1.json', import.meta.url), 'utf8');
const g = nutritionGuidelinesSchema.parse(JSON.parse(raw));

const ctx = (over: Partial<NutrientContext>): NutrientContext => ({
  profiles: [],
  stops: [],
  diagnosesAnswered: true,
  ckdStage: null,
  stoneType: null,
  heightCm: 175,
  weightKg: 70, // BMI 22.9: actual weight
  dryWeightKg: null,
  labs: { potassium: 'unknown', phosphorus: 'unknown' },
  prescriptions: { potassium: null, phosphorus: null },
  allowUnapproved: false,
  ...over,
});
const targets = (over: Partial<NutrientContext>) => computeNutrientTargets(g, ctx(over));
const t = (over: Partial<NutrientContext>, n: string) => targets(over).targets.find((x) => x.nutrient === n);

describe('nutrition-guidelines v1: file and registry', () => {
  it('parses, is approved and every rule cites a known source', () => {
    expect(g).toMatchObject({ status: 'approved', approvedBy: 'Dr. Leyla Elmarlı Babayeva', approvedAt: '2026-12-05' });
    for (const gov of allGovernance(g)) expect(g.sources[gov.source]).toBeDefined();
  });

  it('lists exactly these rules as awaiting nephrologist approval (they do not run for patients)', () => {
    const pending = allGovernance(g).filter((x) => x.approval === 'requires_approval').map((x) => x.id).sort();
    expect(pending).toEqual(['calcium.ckd3_4', 'monitor.above_target_weight', 'phosphorus.source_by_category', 'potassium.high_food_threshold']);
  });

  it('old hard-coded rule files and values are gone', () => {
    for (const f of ['nutrients.v1.json', 'fluid.v1.json', 'fluid.v2.json', 'meal-validation.v1.json']) {
      expect(existsSync(new URL(`./${f}`, import.meta.url))).toBe(false);
    }
    expect(raw).not.toContain('residual_urine_plus'); // urine + 500 ml allowance
    expect(raw).not.toContain('kcalPerKgByActivity'); // 25/30/35 by activity
    expect(g.sodium.every((r) => r.maxMg === 2300)).toBe(true); // was 2000
  });

  it('the engines hold no clinical numbers (comments aside)', () => {
    const forbidden = /\b(0\.28|0\.43|0\.55|0\.6|0\.8|1\.0|1\.2|2300|2000|2500|500|800|1000|1200|25|30|35|38)\b/;
    for (const file of ['nutrients.ts', 'fluid.ts']) {
      const src = readFileSync(new URL(`../../../../packages/domain/src/rules/${file}`, import.meta.url), 'utf8')
        .replace(/\/\*[\s\S]*?\*\//g, '')
        .replace(/\/\/.*$/gm, '');
      // fluid.ts converts kg → ml (× 1000) and minutes → hours (÷ 60): units, not clinical values.
      const code = src.replace(/idwgKg \* 1000/g, '');
      expect(code, file).not.toMatch(forbidden);
    }
  });
});

describe('energy and protein ranges per stage (70 kg)', () => {
  it('hemodialysis (dry weight 70): protein 70–84 g, energy 1750–2450 kcal', () => {
    const over = { profiles: ['hemodialysis'], dryWeightKg: 70 };
    expect(targets(over).weight).toMatchObject({ kg: 70, kind: 'dry' });
    expect(t(over, 'protein')).toMatchObject({ status: 'ready', min: 70, max: 84 });
    expect(t(over, 'energy')).toMatchObject({ status: 'ready', min: 1750, max: 2450 });
  });

  it('hemodialysis without a dry weight: no number', () => {
    expect(t({ profiles: ['hemodialysis'] }, 'protein')).toMatchObject({ status: 'incomplete_data', min: null });
  });

  it('CKD G3a without diabetes: 0.55–0.60 → 39–42 g; ISRNM and keto-analogue ranges stored, not default', () => {
    const p = t({ profiles: ['ckd'], ckdStage: 'g3a' }, 'protein');
    expect(p).toMatchObject({ status: 'ready', min: 39, max: 42 });
    expect(p?.sources[0]).toMatchObject({ sourceId: 'KDOQI2020', evidenceGrade: '1A' });
    expect(p?.alternatives).toEqual([
      expect.objectContaining({ kind: 'alternative', min: 42, max: 56 }),
      expect.objectContaining({ kind: 'prescription_only', min: 20, max: 30 }),
    ]);
  });

  it('CKD G4 with diabetes (dkd): 0.6–0.8 → 42–56 g (OPINION)', () => {
    const p = t({ profiles: ['ckd', 'diabetes', 'dkd'], ckdStage: 'g4' }, 'protein');
    expect(p).toMatchObject({ status: 'ready', min: 42, max: 56 });
    expect(p?.sources[0]?.evidenceGrade).toBe('OPINION');
  });

  it('transplant: 0.8 → 56 g; energy 1750–2450', () => {
    expect(t({ profiles: ['transplant'] }, 'protein')).toMatchObject({ min: 56, max: 56 });
    expect(t({ profiles: ['transplant'] }, 'energy')).toMatchObject({ min: 1750, max: 2450 });
  });

  it('CKD G1–G2: energy applies, protein and sodium are not covered → the doctor decides', () => {
    expect(t({ profiles: ['ckd'], ckdStage: 'g2' }, 'energy')).toMatchObject({ status: 'ready', min: 1750 });
    expect(t({ profiles: ['ckd'], ckdStage: 'g2' }, 'protein')).toMatchObject({ status: 'requires_clinician_review' });
    expect(t({ profiles: ['ckd'], ckdStage: 'g2' }, 'sodium')).toMatchObject({ status: 'requires_clinician_review' });
  });

  it('CKD without a stage: never guessed', () => {
    expect(t({ profiles: ['ckd'] }, 'protein')).toMatchObject({ status: 'incomplete_data' });
    expect(t({ profiles: ['ckd'] }, 'sodium')).toMatchObject({ status: 'incomplete_data' });
  });

  it('transplant + CKD G3 (different protein rules) → requires clinician review, never averaged', () => {
    expect(t({ profiles: ['ckd', 'transplant'], ckdStage: 'g3b' }, 'protein')).toMatchObject({ status: 'requires_clinician_review', min: null });
  });

  it('overweight: weight at BMI 25 (reconfirm), 175 cm → 76.6 kg', () => {
    const r = targets({ profiles: ['transplant'], weightKg: 95 });
    expect(r.weight).toMatchObject({ kg: 76.6, kind: 'ideal_bmi' });
    expect(r.weight?.source.approval).toBe('reconfirm');
  });
});

describe('sodium: fixed maximum < 2300 mg', () => {
  it('CKD G3–G5, dialysis, transplant; dialysis links sodium to fluid control', () => {
    expect(t({ profiles: ['ckd'], ckdStage: 'g5' }, 'sodium')).toMatchObject({ status: 'ready', max: 2300, min: null });
    expect(t({ profiles: ['transplant'] }, 'sodium')).toMatchObject({ max: 2300 });
    const hd = t({ profiles: ['hemodialysis', 'ckd'], dryWeightKg: 70 }, 'sodium');
    expect(hd).toMatchObject({ max: 2300 });
    expect(hd?.reason).toContain('çəki artımı');
  });
});

describe('potassium and phosphorus: monitoring unless a clinician sets a limit', () => {
  it('no individual limit → monitoring, no number', () => {
    for (const n of ['potassium', 'phosphorus']) {
      expect(t({ profiles: ['hemodialysis'], dryWeightKg: 70 }, n)).toMatchObject({ status: 'monitoring', min: null, max: null, alert: null });
    }
  });

  it('latest lab above the laboratory range → monitoring with a "talk to your doctor" alert, still no number', () => {
    const k = t({ profiles: ['ckd'], ckdStage: 'g4', labs: { potassium: 'high', phosphorus: 'unknown' } }, 'potassium');
    expect(k).toMatchObject({ status: 'monitoring', alert: 'lab_high', max: null });
  });

  it("the clinician's limit is used when given", () => {
    const p = t({ profiles: ['hemodialysis'], prescriptions: { potassium: null, phosphorus: 900 } }, 'phosphorus');
    expect(p).toMatchObject({ status: 'prescribed', max: 900 });
  });
});

describe('calcium', () => {
  it('CKD 3–4 (800–1000 mg) awaits approval: not applied for patients', () => {
    expect(t({ profiles: ['ckd'], ckdStage: 'g3b' }, 'calcium')).toBeUndefined();
    expect(t({ profiles: ['ckd'], ckdStage: 'g3b', allowUnapproved: true }, 'calcium')).toMatchObject({ min: 800, max: 1000 });
  });

  it('calcium stones: 1000–1200 mg; other stone types none; unknown type → missing data', () => {
    expect(t({ profiles: ['stones'], stoneType: 'calcium_oxalate' }, 'calcium')).toMatchObject({ status: 'ready', min: 1000, max: 1200 });
    expect(t({ profiles: ['stones'], stoneType: 'uric_acid' }, 'calcium')).toBeUndefined();
    expect(t({ profiles: ['stones'] }, 'calcium')).toMatchObject({ status: 'incomplete_data' });
  });

  it('not applied automatically in advanced CKD or dialysis', () => {
    expect(t({ profiles: ['stones', 'ckd'], ckdStage: 'g4', stoneType: 'calcium_oxalate' }, 'calcium')).toBeUndefined();
    expect(t({ profiles: ['stones', 'hemodialysis'], stoneType: 'calcium_oxalate' }, 'calcium')).toBeUndefined();
  });
});

describe('conditional and informational rules', () => {
  it('stones animal protein is guidance only (info), never enforced', () => {
    expect(t({ profiles: ['stones'], stoneType: 'calcium_oxalate' }, 'animal_protein')).toMatchObject({ status: 'info', min: 56, max: 70 });
  });

  it('fiber 25–38 g is information', () => {
    expect(t({ profiles: ['hemodialysis'], dryWeightKg: 70 }, 'fiber')).toMatchObject({ status: 'info', min: 25, max: 38 });
  });

  it('diabetes: carbohydrate monitored, no universal number', () => {
    expect(t({ profiles: ['diabetes'] }, 'carbohydrate')).toMatchObject({ status: 'info', min: null, max: null });
  });
});

describe('fluid: the app never calculates a limit', () => {
  const resolve = (profiles: string[], answers: Record<string, unknown> = {}, prescription: FluidPrescription | null = null) => {
    const rec = recommendFluid(g, { profiles, ckdStage: null, answers, allowUnapproved: false });
    return resolveFluid(g, { stops: [], diagnosesAnswered: true, ...rec, prescription });
  };

  it('hemodialysis without a prescription → monitoring: no number, no drink reminders; sodium linked', () => {
    const r = resolve(['hemodialysis']);
    expect(r).toMatchObject({ status: 'monitoring', reason: 'prescription_only' });
    expect(intakeTarget(r)).toBeNull();
    expect(remindToDrink(r)).toBe(false);
    if (r.status === 'monitoring') expect(r.note).toContain('2300');
  });

  it("hemodialysis with the dialysis team's limit → that number", () => {
    const r = resolve(['hemodialysis'], {}, { kind: 'maximum', ml: 1000, prescribedBy: 'd', prescribedAt: '2026-12-05T00:00:00Z' });
    expect(intakeTarget(r)).toEqual({ kind: 'maximum', ml: 1000 });
  });

  it('stones: urine target 2.0–2.5 L; never with dialysis; edema → doctor', () => {
    expect(resolve(['stones'])).toMatchObject({ status: 'guideline', recommendations: [{ parameter: 'urine_volume', ml: 2000, upperMl: 2500 }] });
    expect(resolve(['stones', 'hemodialysis'])).toMatchObject({ status: 'monitoring' });
    expect(resolve(['stones', 'glomerular'], { 'gn.edema': true })).toMatchObject({ status: 'requires_clinician_review', reason: 'answer_review' });
  });

  it('monitor thresholds come from the reference', () => {
    expect(g.fluid.idwg.alertPercentOfTargetWeight).toBe(4);
    expect(g.fluid.ufRate.alertAboveMlPerHourPerKg).toBe(10);
    expect(g.fluid.aboveTargetWeight).toMatchObject({ alertAboveKg: 2, consecutiveSessions: null });
  });
});

describe('phosphorus source of foods (KDIGO 2017 4.1.8)', () => {
  it('awaits approval: no source shown for patients', () => {
    expect(phosphorusSourceOf(g, 'meat', false)).toBeNull();
  });

  it('additive strongest, animal moderate, plant weakest; unmapped categories unknown', () => {
    expect(g.phosphorus.warningBySource).toEqual({ additive: 'strong', animal: 'moderate', plant: 'weak' });
    expect(phosphorusSourceOf(g, 'meat', true)).toMatchObject({ source: 'animal', warning: 'moderate' });
    expect(phosphorusSourceOf(g, 'legumes', true)).toMatchObject({ source: 'plant', warning: 'weak' });
    expect(phosphorusSourceOf(g, 'sweets', true)).toBeNull();
  });
});
