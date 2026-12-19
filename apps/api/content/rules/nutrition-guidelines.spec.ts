import { existsSync, readFileSync } from 'node:fs';
import {
  allGovernance,
  foodChoices,
  stoneGuidance,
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

// The single clinical reference (nutrition-guidelines v8) with the real file.

const raw = readFileSync(new URL('./nutrition-guidelines.v8.json', import.meta.url), 'utf8');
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

describe('nutrition-guidelines v8: file and registry', () => {
  it('parses, is approved and every rule cites a known source', () => {
    expect(g).toMatchObject({ status: 'approved', approvedBy: 'Dr. Leyla Elmarlı Babayeva', approvedAt: '2026-12-20' });
    for (const gov of allGovernance(g)) expect(g.sources[gov.source]).toBeDefined();
  });

  it('lists exactly these rules as awaiting nephrologist approval (they do not run for patients)', () => {
    const pending = allGovernance(g).filter((x) => x.approval === 'requires_approval').map((x) => x.id).sort();
    expect(pending).toEqual([]);
    // Owner decisions 2026-12-13: nothing in the reference is left awaiting approval or reconfirmation.
    expect(allGovernance(g).filter((x) => x.approval !== 'approved').map((x) => x.id)).toEqual([]);
  });

  it('old hard-coded rule files and values are gone', () => {
    for (const f of ['nutrients.v1.json', 'fluid.v1.json', 'fluid.v2.json', 'meal-validation.v1.json']) {
      expect(existsSync(new URL(`./${f}`, import.meta.url))).toBe(false);
    }
    expect(raw).not.toContain('residual_urine_plus'); // urine + 500 ml allowance
    expect(raw).not.toContain('kcalPerKgByActivity'); // 25/30/35 by activity
    // < 2300 mg (KDOQI 2020); < 2000 mg only for diabetes + CKD (KDIGO 2022, owner decision 2026-12-13).
    expect(g.sodium.map((r) => [r.governance.id, r.maxMg])).toEqual([['sodium.ckd3_5', 2300], ['sodium.ckd3_5_diabetes', 2000], ['sodium.dialysis', 2300], ['sodium.dialysis_diabetes', 2000], ['sodium.transplant', 2300], ['sodium.stones', 1970], ['sodium.stones.cystine', 2000], ['sodium.glomerular.edema_bp', 2000], ['sodium.glomerular.base', 2300]]);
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

  it('CKD G3a without diabetes: 0.8 → 56 g (KDIGO 2024); 0.55–0.60 and keto-analogue ranges only by prescription', () => {
    const p = t({ profiles: ['ckd'], ckdStage: 'g3a' }, 'protein');
    expect(p).toMatchObject({ status: 'ready', min: 56, max: 56 });
    expect(p?.sources[0]).toMatchObject({ sourceId: 'KDIGO2024', evidenceGrade: '2C' });
    expect(p?.alternatives).toEqual([
      expect.objectContaining({ kind: 'alternative', min: 42, max: 56 }),
      expect.objectContaining({ kind: 'prescription_only', min: 39, max: 42 }),
      expect.objectContaining({ kind: 'prescription_only', min: 20, max: 30 }),
    ]);
  });

  it('CKD G4 with diabetes (dkd): 0.6–0.8 → 42–56 g (OPINION)', () => {
    const p = t({ profiles: ['ckd', 'diabetes', 'dkd'], ckdStage: 'g4' }, 'protein');
    expect(p).toMatchObject({ status: 'ready', min: 42, max: 56 });
    expect(p?.sources[0]?.evidenceGrade).toBe('OPINION');
  });

  it('transplant (owner 2026-12-14): no universal protein (KDOQI has none) → doctor; energy 25–35 in the stable phase', () => {
    expect(t({ profiles: ['transplant'], transplantPhase: 'stable' }, 'protein')).toMatchObject({ status: 'requires_clinician_review', min: null });
    expect(t({ profiles: ['transplant'], transplantPhase: 'stable' }, 'energy')).toMatchObject({ min: 1750, max: 2450 });
    expect(t({ profiles: ['transplant'], transplantPhase: 'stable', individualTargets: { protein: { min: 1, max: 1 } } }, 'protein')).toMatchObject({ status: 'prescribed', min: 70, max: 70 });
  });

  it('transplant phase: not set, unknown or dysfunction → no automatic targets; early → doctor, literature only as reference', () => {
    for (const transplantPhase of [undefined, 'unknown', 'dysfunction'] as const) {
      expect(targets({ profiles: ['transplant'], transplantPhase })).toMatchObject({ status: 'requires_clinician_review', targets: [] });
    }
    const early = targets({ profiles: ['transplant'], transplantPhase: 'early' });
    const p = early.targets.find((x) => x.nutrient === 'protein');
    expect(p).toMatchObject({ status: 'requires_clinician_review', min: null });
    expect(p?.alternatives[0]).toMatchObject({ kind: 'reference', min: 84, max: 98 });
    expect(early.targets.find((x) => x.nutrient === 'energy')).toMatchObject({ status: 'requires_clinician_review', min: null });
    const own = targets({ profiles: ['transplant'], transplantPhase: 'early', individualTargets: { protein: { min: 1.3, max: 1.3 }, energy: { min: 30, max: 30 } } });
    expect(own.targets.find((x) => x.nutrient === 'protein')).toMatchObject({ status: 'prescribed', min: 91 });
    expect(own.targets.find((x) => x.nutrient === 'energy')).toMatchObject({ status: 'prescribed', min: 2100 });
    // On dialysis after a transplant: hemodialysis rules, the phase gate does not apply.
    expect(targets({ profiles: ['transplant', 'hemodialysis'], dryWeightKg: 70 }).status).not.toBe('requires_clinician_review');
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

  it('two modules with different protein values → requires clinician review, never averaged', () => {
    // transplant: protein only from the doctor, never a CKD rule
    expect(t({ profiles: ['ckd', 'transplant'], ckdStage: 'g3b', transplantPhase: 'stable' }, 'protein')).toMatchObject({ status: 'requires_clinician_review', min: null });
  });

  it('overweight: weight at BMI 25 (approved 2026-12-13), 175 cm → 76.6 kg', () => {
    const r = targets({ profiles: ['transplant'], transplantPhase: 'stable', weightKg: 95 });
    expect(r.weight).toMatchObject({ kg: 76.6, kind: 'ideal_bmi' });
    expect(r.weight?.source.approval).toBe('approved');
  });
});

describe('sodium: fixed maximum < 2300 mg', () => {
  it('CKD G3–G5, dialysis, transplant; dialysis links sodium to fluid control', () => {
    expect(t({ profiles: ['ckd'], ckdStage: 'g5' }, 'sodium')).toMatchObject({ status: 'ready', max: 2300, min: null });
    expect(t({ profiles: ['transplant'], transplantPhase: 'stable' }, 'sodium')).toMatchObject({ max: 2300 });
    // diabetes + hemodialysis: < 2000 mg (owner decision 2026-12-14); without diabetes 2300
    expect(t({ profiles: ['hemodialysis', 'diabetes', 'dkd'], dryWeightKg: 70 }, 'sodium')).toMatchObject({ status: 'ready', max: 2000, ruleIds: ['sodium.dialysis_diabetes'] });
    // diabetes + CKD (not on dialysis): < 2000 mg (KDIGO 2022, owner decision 2026-12-13)
    expect(t({ profiles: ['ckd', 'diabetes', 'dkd'], ckdStage: 'g3a' }, 'sodium')).toMatchObject({ status: 'ready', max: 2000, ruleIds: ['sodium.ckd3_5_diabetes'] });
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
  it('CKD 3–4: 800–1000 mg (approved 2026-12-13); not in CKD G5', () => {
    expect(t({ profiles: ['ckd'], ckdStage: 'g3b' }, 'calcium')).toMatchObject({ status: 'ready', min: 800, max: 1000 });
    expect(t({ profiles: ['ckd'], ckdStage: 'g5' }, 'calcium')).toBeUndefined();
  });

  it('stones (every type, EAU 2025 4.2.2): calcium 1000–1200 mg, never restricted', () => {
    for (const stoneType of ['calcium_oxalate', 'calcium_phosphate', 'uric_acid', 'cystine', 'struvite', null]) {
      expect(t({ profiles: ['stones'], stoneType }, 'calcium')).toMatchObject({ status: 'ready', min: 1000, max: 1200, ruleIds: ['calcium.stones'] });
    }
  });

  it('stones + CKD 3: two different values → the doctor decides', () => {
    expect(t({ profiles: ['stones', 'ckd'], ckdStage: 'g3a', stoneType: 'calcium_oxalate' }, 'calcium')).toMatchObject({ status: 'requires_clinician_review' });
  });

  it('not applied automatically in advanced CKD or dialysis', () => {
    // Advanced CKD: the stone rule stops, the CKD 3–4 rule decides.
    expect(t({ profiles: ['stones', 'ckd'], ckdStage: 'g4', stoneType: 'calcium_oxalate' }, 'calcium')).toMatchObject({ ruleIds: ['calcium.ckd3_4'], min: 800 });
    expect(t({ profiles: ['stones', 'hemodialysis'], stoneType: 'calcium_oxalate' }, 'calcium')).toBeUndefined();
  });
});

describe('conditional and informational rules', () => {
  it('stones animal protein is guidance only (info), never enforced', () => {
    expect(t({ profiles: ['stones'], stoneType: 'calcium_oxalate' }, 'animal_protein')).toMatchObject({ status: 'info', min: 56, max: 70 });
    expect(t({ profiles: ['stones'] }, 'animal_protein')).toMatchObject({ status: 'info', ruleIds: ['animal_protein.stones'] });
  });

  it('uric acid stones: animal protein maximum 1.0 g/kg is checked in menus; with a kidney profile only info', () => {
    expect(t({ profiles: ['stones'], stoneType: 'uric_acid' }, 'animal_protein')).toMatchObject({ status: 'ready', min: null, max: 70, ruleIds: ['animal_protein.stones.uric_acid'] });
    expect(t({ profiles: ['stones', 'ckd'], ckdStage: 'g2', stoneType: 'uric_acid' }, 'animal_protein')).toMatchObject({ status: 'info' });
  });

  it('stone sodium: NaCl 5 g (1970 mg), cystine 2 g; unknown type → missing data; with CKD → doctor', () => {
    expect(t({ profiles: ['stones'], stoneType: 'calcium_oxalate' }, 'sodium')).toMatchObject({ status: 'ready', max: 1970 });
    expect(t({ profiles: ['stones'], stoneType: 'cystine' }, 'sodium')).toMatchObject({ status: 'ready', max: 2000 });
    expect(t({ profiles: ['stones'] }, 'sodium')).toMatchObject({ status: 'incomplete_data' });
    expect(t({ profiles: ['stones', 'ckd'], ckdStage: 'g3a', stoneType: 'uric_acid' }, 'sodium')).toMatchObject({ status: 'requires_clinician_review' });
  });

  it('confirmed findings (v5): hyperoxaluria excludes the oxalate list; hyperuricosuria enforces animal protein and avoids red meat', () => {
    const fc = (stoneType: string, stoneFindings: string[], profiles = ['stones']) => foodChoices(g, { profiles, potassiumHigh: false, stoneType, stoneFindings, allowUnapproved: false });
    expect([...fc('calcium_oxalate', []).exclude.keys()]).toEqual([]);
    expect([...fc('calcium_oxalate', ['hyperoxaluria']).exclude.keys()]).toEqual(['spinach_raw', 'beet_raw', 'almonds', 'walnuts', 'hazelnuts']);
    expect([...fc('struvite', ['enteric_hyperoxaluria']).exclude.keys()]).toContain('beet_raw');
    expect([...fc('uric_acid', ['hyperoxaluria']).exclude.keys()]).toEqual([]);
    expect(fc('calcium_oxalate', ['hyperuricosuria']).avoid.has('beef_lean_raw')).toBe(true);
    expect(t({ profiles: ['stones'], stoneType: 'calcium_oxalate', stoneFindings: ['hyperuricosuria'] }, 'animal_protein')).toMatchObject({ status: 'ready', max: 70, ruleIds: ['animal_protein.stones.hyperuricosuria'] });
    expect(t({ profiles: ['stones'], stoneType: 'calcium_oxalate' }, 'animal_protein')).toMatchObject({ status: 'info' });
  });

  it('hypocitraturia prefers citrus, never with a kidney profile', () => {
    const fc = (profiles: string[]) => foodChoices(g, { profiles, potassiumHigh: false, stoneType: 'calcium_oxalate', stoneFindings: ['hypocitraturia'], allowUnapproved: false });
    expect(fc(['stones']).ruleIds).toContain('food_choice.stones.hypocitraturia');
    expect(fc(['stones', 'ckd']).ruleIds).not.toContain('food_choice.stones.hypocitraturia');
  });

  it('finding guidance only after confirmation; primary hyperoxaluria blocks the personal menu', () => {
    const gd = (stoneFindings: string[]) => stoneGuidance(g, { profiles: ['stones'], stoneType: 'calcium_oxalate', stoneFindings, allowUnapproved: false });
    expect(gd([]).map((x) => x.ruleId)).not.toContain('stones.caox.hypercalciuria');
    expect(gd(['hypercalciuria']).map((x) => x.ruleId)).toContain('stones.caox.hypercalciuria');
    expect(gd(['primary_hyperoxaluria']).some((x) => x.requiresReview)).toBe(true);
    expect(gd([]).some((x) => x.requiresReview)).toBe(false);
  });

  it('stone guidance by type; doctor reminders marked; nothing without the stones profile', () => {
    const ids = (stoneType: string | null) => stoneGuidance(g, { profiles: ['stones'], stoneType, allowUnapproved: false }).map((x) => x.ruleId);
    expect(ids('struvite')).toContain('stones.str.infection_first');
    expect(ids('calcium_phosphate')).toContain('stones.cap.no_alkalinising');
    expect(ids('calcium_phosphate')).not.toContain('stones.ua.ph_target');
    expect(ids(null)).toEqual(['stones.general.water', 'stones.general.plants', 'stones.general.lifestyle', 'stones.general.workup']);
    expect(stoneGuidance(g, { profiles: ['ckd'], stoneType: 'cystine', allowUnapproved: false })).toEqual([]);
    expect(stoneGuidance(g, { profiles: ['stones'], stoneType: 'cystine', allowUnapproved: false }).find((x) => x.ruleId === 'stones.cys.ph')).toMatchObject({ audience: 'doctor' });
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

  it('stones: urine > 2.5 L (cystine > 3 L); never with dialysis; edema or CKD/transplant → doctor', () => {
    expect(resolve(['stones'])).toMatchObject({ status: 'guideline', recommendations: [{ parameter: 'urine_volume', ml: 2500, upperMl: null }] });
    expect(resolve(['stones'], { 'stones.type': 'cystine' })).toMatchObject({ status: 'guideline', recommendations: [{ ml: 3000, ruleId: 'fluid.stones.cystine' }] });
    expect(resolve(['stones', 'ckd'])).toMatchObject({ status: 'requires_clinician_review', reason: 'answer_review' });
    expect(resolve(['stones', 'transplant'])).toMatchObject({ status: 'requires_clinician_review' });
    expect(resolve(['stones', 'hemodialysis'])).toMatchObject({ status: 'monitoring' });
    expect(resolve(['stones', 'glomerular'], { 'gn.edema': true })).toMatchObject({ status: 'requires_clinician_review', reason: 'answer_review' });
    // heart failure (owner 2026-12-20): no automatic fluid advice, the doctor decides
    expect(resolve(['stones'], { 'stones.heart_failure': true })).toMatchObject({ status: 'requires_clinician_review', reason: 'answer_review' });
    expect(resolve(['stones'], { 'stones.type': 'cystine', 'stones.heart_failure': true })).toMatchObject({ status: 'requires_clinician_review' });
    expect(resolve(['stones'], { 'stones.heart_failure': false })).toMatchObject({ status: 'guideline' });
  });

  it('monitor thresholds come from the reference', () => {
    expect(g.fluid.idwg.alertPercentOfTargetWeight).toBe(4);
    expect(g.fluid.ufRate.alertAboveMlPerHourPerKg).toBe(10);
    expect(g.fluid.aboveTargetWeight).toMatchObject({ alertAboveKg: 2, consecutiveSessions: 2 });
  });
});

describe('phosphorus source of foods (KDIGO 2017 4.1.8)', () => {
  it('approved 2026-12-09: shown for patients without the dev flag', () => {
    expect(phosphorusSourceOf(g, 'meat', false)).toMatchObject({ source: 'animal' });
  });

  it('additive strongest, animal moderate, plant weakest; unmapped categories unknown', () => {
    expect(g.phosphorus.warningBySource).toEqual({ additive: 'strong', animal: 'moderate', plant: 'weak' });
    expect(phosphorusSourceOf(g, 'meat', true)).toMatchObject({ source: 'animal', warning: 'moderate' });
    expect(phosphorusSourceOf(g, 'legumes', true)).toMatchObject({ source: 'plant', warning: 'weak' });
    expect(phosphorusSourceOf(g, 'sweets', true)).toBeNull();
  });
});

describe('low albumin (owner decision 2026-12-13, variant A)', () => {
  it('protein moves to the top of the approved range; a single value stays', () => {
    expect(t({ profiles: ['hemodialysis'], dryWeightKg: 70, albuminLow: true }, 'protein')).toMatchObject({ status: 'ready', min: 84, max: 84, ruleIds: ['protein.dialysis', 'protein.albumin_low'] });
    expect(t({ profiles: ['hemodialysis'], dryWeightKg: 70 }, 'protein')).toMatchObject({ min: 70, max: 84 });
    expect(t({ profiles: ['ckd'], ckdStage: 'g3a', albuminLow: true }, 'protein')).toMatchObject({ min: 56, max: 56, ruleIds: ['protein.ckd3_5_nd_no_diabetes'] });
  });
});

describe('glomerular disease (KDIGO 2021 GN + updates; owner decisions 2026-12-19)', () => {
  const gn = (over: Partial<NutrientContext>) => ({ profiles: ['glomerular'], ckdStage: 'g2' as const, proteinuria: { pcrMgPerG: null, approximate: null }, ...over });

  it('protein needs the protein/creatinine ratio and the stage; nothing is guessed', () => {
    expect(t(gn({}), 'protein')).toMatchObject({ status: 'incomplete_data', min: null });
    expect(t(gn({ ckdStage: null, proteinuria: { pcrMgPerG: 4000, approximate: null } }), 'protein')).toMatchObject({ status: 'incomplete_data', min: null });
  });

  it('nephrotic (PCR ≥ 3000 mg/g), eGFR ≥ 60: 0.8–1.0 g/kg + the measured loss, at most 5 g; a range answer adds nothing', () => {
    expect(t(gn({ proteinuria: { pcrMgPerG: 4000, approximate: null } }), 'protein')).toMatchObject({ status: 'ready', min: 60, max: 74 });
    expect(t(gn({ proteinuria: { pcrMgPerG: 9000, approximate: null } }), 'protein')).toMatchObject({ min: 61, max: 75 });
    expect(t(gn({ proteinuria: { pcrMgPerG: null, approximate: 'nephrotic' } }), 'protein')).toMatchObject({ min: 56, max: 70 });
  });

  it('nephrotic, eGFR < 60: 0.8 g/kg, no add-back, no alternative below 0.6', () => {
    const p = t(gn({ ckdStage: 'g3b', proteinuria: { pcrMgPerG: 4000, approximate: null } }), 'protein');
    expect(p).toMatchObject({ status: 'ready', min: 56, max: 56 });
    const both = t(gn({ profiles: ['glomerular', 'ckd'], ckdStage: 'g4', proteinuria: { pcrMgPerG: 4000, approximate: null } }), 'protein');
    expect(both).toMatchObject({ status: 'ready', min: 56, max: 56 });
    expect(both!.alternatives.every((a) => a.min >= 0.6 * 70)).toBe(true);
  });

  it('not nephrotic: the CKD stage rules (option A)', () => {
    expect(t(gn({ ckdStage: 'g3a', proteinuria: { pcrMgPerG: 1200, approximate: null } }), 'protein')).toMatchObject({ status: 'ready', min: 56, max: 56 });
    expect(t(gn({ ckdStage: 'g2', proteinuria: { pcrMgPerG: null, approximate: 'not_nephrotic' } }), 'protein')).toMatchObject({ status: 'requires_clinician_review' });
  });

  it('energy 35 kcal/kg (eGFR < 60: 30–35); BMI ≥ 30: 25–30 kcal/kg on the BMI-25 weight', () => {
    expect(t(gn({}), 'energy')).toMatchObject({ min: 2450, max: 2450 });
    expect(t(gn({ ckdStage: 'g3a' }), 'energy')).toMatchObject({ min: 2100, max: 2450 });
    // 170 cm, 100 kg: BMI 34.6 → weight basis 72.3 kg
    expect(t(gn({ heightCm: 170, weightKg: 100 }), 'energy')).toMatchObject({ min: 1808, max: 2169, ruleIds: ['energy.glomerular.obesity'] });
    // with CKD: 25–35 vs 30–35 → the doctor
    expect(t(gn({ profiles: ['glomerular', 'ckd'], ckdStage: 'g3a' }), 'energy')).toMatchObject({ status: 'requires_clinician_review' });
  });

  it('sodium < 2000 mg only with edema or blood pressure ≥ 140; otherwise 2300', () => {
    expect(t(gn({}), 'sodium')).toMatchObject({ max: 2300 });
    expect(t(gn({ answers: { 'gn.edema': true } }), 'sodium')).toMatchObject({ max: 2000 });
    expect(t(gn({ answers: { 'gn.blood_pressure_sys': 'bp_140_159' } }), 'sodium')).toMatchObject({ max: 2000 });
    expect(t(gn({ answers: { 'gn.blood_pressure_sys': 'bp_lt_140', 'gn.edema': false } }), 'sodium')).toMatchObject({ max: 2300 });
  });

  it('lupus nephritis: calcium 1000–1200 mg; with CKD 3–4 (800–1000) the doctor decides', () => {
    expect(t(gn({ answers: { 'gn.type': 'lupus' } }), 'calcium')).toMatchObject({ min: 1000, max: 1200 });
    expect(t(gn({}), 'calcium')).toBeUndefined();
    expect(t(gn({ profiles: ['glomerular', 'ckd'], ckdStage: 'g3a', answers: { 'gn.type': 'lupus' } }), 'calcium')).toMatchObject({ status: 'requires_clinician_review' });
  });

  it('hyperlipidemia: red meat "avoid"; on hemodialysis the GN rules do not apply', () => {
    const fc = foodChoices(g, { profiles: ['glomerular'], potassiumHigh: false, hba1cPercent: null, stoneType: null, stoneFindings: [], answers: { 'gn.hyperlipidemia': true }, allowUnapproved: false });
    expect(fc.avoid.has('beef_lean_raw')).toBe(true);
    expect(t(gn({ profiles: ['glomerular', 'hemodialysis'], dryWeightKg: 70, proteinuria: { pcrMgPerG: 4000, approximate: null } }), 'protein')).toMatchObject({ min: 70, max: 84 });
  });
});

describe('stones + heart failure (owner 2026-12-20)', () => {
  it('a "yes" to heart failure sends both stone fluid rules to the doctor', () => {
    const rules = g.fluid.rules.filter((r) => r.parameter === 'urine_volume' && r.profiles.includes('stones'));
    expect(rules).toHaveLength(2);
    for (const r of rules) expect(r.reviewIfAnswers).toContainEqual({ field: 'stones.heart_failure', equals: true });
  });
});
