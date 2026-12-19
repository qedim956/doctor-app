import { localize } from '@clinic/domain';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import {
  type Answer,
  type Answers,
  defineQuestionnaire,
  progress,
  validateAnswers,
  visiblePages,
} from '@clinic/domain';

// Flow tests for the DRAFT intake content: multiple concurrent diagnoses (CLAUDE.md §1.8),
// out-of-scope profiles stop with a safety state (§2, §7),
// no irrelevant question and no question asked twice.

const raw: unknown = JSON.parse(
  readFileSync(fileURLToPath(new URL('./intake.v10.json', import.meta.url)), 'utf8'),
);
const { schema, warnings } = defineQuestionnaire(raw);

const v = (value: string | number | boolean | string[]): Answer => ({ value });
const DIAGNOSES = schema.fields.find((f) => f.key === 'dx.conditions');
const diagnosisValues = DIAGNOSES?.kind === 'multi_choice' ? DIAGNOSES.options.map((o) => o.value) : [];
const dx = (...values: string[]): Answers => ({ 'dx.conditions': v(values) });

function visibleKeys(answers: Answers, known: Answers) {
  return visiblePages(schema, answers, known).flatMap((p) => p.fields.map((f) => f.key));
}

const adult = (sex: 'male' | 'female'): Answers => ({ 'core.sex': v(sex), 'core.age': v(50) });

describe('intake v10 (draft) definition', () => {
  it('is approved by the clinical owner after the item-by-item review (2026-12-03; prediabetes 2026-12-13/14; GN 2026-12-19; heart failure 2026-12-20)', () => {
    expect(schema).toMatchObject({ status: 'approved', approvedBy: 'Dr. Leyla Elmarlı Babayeva', approvedAt: '2026-12-20' });
  });

  it('warns for every asked field: no rules engine yet, so used_by_rules is empty (§6.1.1)', () => {
    const asked = schema.fields.filter((f) => f.kind !== 'system');
    for (const f of asked) expect(warnings).toContain(`field "${f.key}" is not used by any rule (§6.1.1)`);
  });

  it('asks diagnoses as one multi-choice question (CLAUDE.md §1.8)', () => {
    expect(DIAGNOSES?.kind).toBe('multi_choice');
    expect(diagnosisValues).toEqual([
      'ckd',
      'hemodialysis',
      'peritoneal_dialysis',
      'stones',
      'glomerular',
      'transplant',
      'none',
      'unsure',
    ]);
  });

  it('every stop carries a safety state', () => {
    for (const st of schema.stops) {
      expect(['out_of_scope', 'conflicting_data', 'requires_clinician_review', 'blocked']).toContain(st.status);
    }
  });
});

/** Every non-empty subset of the diagnosis options. */
function subsets(values: string[]): string[][] {
  const out: string[][] = [];
  for (let mask = 1; mask < 1 << values.length; mask++) out.push(values.filter((_, i) => mask & (1 << i)));
  return out;
}

describe('intake v10: every combination of diabetes × diagnoses', () => {
  const diabetesAnswers: Array<Answer> = [v(true), v(false), { unknown: true }];
  const combos = subsets(diagnosisValues);

  for (const sex of ['male', 'female'] as const) {
    for (const dm of diabetesAnswers) {
      const label = `${sex}, diabetes=${'value' in dm ? String(dm.value) : 'unknown'}`;
      it(`${label}: all diagnosis combinations, no question twice, no irrelevant module`, () => {
        for (const combo of combos) {
          const answers: Answers = { 'core.has_diabetes': dm, ...dx(...combo), 'dx.kidney_tests': v(true) };
          const keys = visibleKeys(answers, adult(sex));
          const at = `dx=${combo.join('+')}`;
          expect(new Set(keys).size, at).toBe(keys.length);

          const isDiabetic = 'value' in dm && dm.value === true;
          if (!isDiabetic) expect(keys.filter((k) => k.startsWith('dm.')), at).toEqual([]);
          if (!combo.includes('stones')) expect(keys.filter((k) => k.startsWith('stones.')), at).toEqual([]);
          if (!combo.includes('glomerular')) expect(keys.filter((k) => k.startsWith('gn.')), at).toEqual([]);
          if (!combo.includes('ckd') && !combo.includes('glomerular')) expect(keys, at).not.toContain('ckd.stage');
          if (sex === 'male') expect(keys, at).not.toContain('core.pregnant');
        }
      });
    }
  }
});

describe('intake v10: profile matrix', () => {
  const step1 = (diabetes: boolean): Answers => ({
    'core.height': v(170),
    'core.weight': v(70),
    'core.allergies': { unknown: true },
    'core.activity': v('moderate'),
    'core.has_diabetes': v(diabetes),
  });

  it('non-diabetic kidney stones: core + stones only (+ calcium)', () => {
    const keys = visibleKeys({ ...step1(false), ...dx('stones') }, adult('male'));
    expect(keys.filter((k) => !k.startsWith('core.') && !k.startsWith('dx.'))).toEqual([
      'lab.calcium',
      'stones.last_episode',
      'stones.type',
      'stones.urine_24h',
      'stones.urine_ph',
      'stones.urate',
      'stones.fluid_intake',
      'stones.heart_failure',
    ]);
  });

  it('non-diabetic CKD: creatinine and potassium are required', () => {
    const p = progress(schema, { ...step1(false), ...dx('ckd') }, adult('male'));
    expect(p.profiles).toEqual(['ckd']);
    expect(p.requiredMissing).toEqual(['lab.creatinine', 'lab.potassium']);
  });

  it('glomerulonephritis (GN 2026-12-19): the protein/creatinine ratio is required, the 24-h question is CKD only', () => {
    const gn = progress(schema, { ...step1(false), ...dx('glomerular') }, adult('female'));
    const ckd = progress(schema, { ...step1(false), ...dx('ckd') }, adult('female'));
    expect(gn.requiredMissing).toContain('lab.pcr');
    expect(gn.requiredMissing).not.toContain('lab.proteinuria');
    expect(ckd.requiredMissing).not.toContain('lab.pcr');
  });

  it('glomerulonephritis: the patient picks the type, the stage is asked; edema with dyspnoea or less urine stops for the doctor', () => {
    const base = { ...step1(false), ...dx('glomerular') };
    const keys = visibleKeys(base, adult('female'));
    expect(keys).toEqual(expect.arrayContaining(['gn.type', 'lab.pcr', 'ckd.stage', 'gn.hyperlipidemia']));
    expect(keys).not.toContain('gn.dyspnea');
    for (const extra of [{ 'gn.dyspnea': { value: true } }, { 'gn.urine_decreased': { value: true } }] as Answers[]) {
      const p = progress(schema, { ...base, 'gn.edema': { value: true }, ...extra }, adult('female'));
      expect(p.stops.map((x) => x.status)).toEqual(['requires_clinician_review']);
    }
  });

  it('a creatinine already in the labs module is not asked', () => {
    const known = { ...adult('male'), 'lab.creatinine': v(150) };
    const p = progress(schema, { ...step1(false), ...dx('ckd') }, known);
    expect(p.requiredMissing).toEqual(['lab.potassium']);
  });

  it('diabetes without kidney disease: kidney labs appear only after "Böyrək analiziniz var? — Bəli"', () => {
    const base = { ...step1(true), ...dx('none') };
    expect(visibleKeys({ ...base, 'dx.kidney_tests': v(false) }, adult('male'))).not.toContain('lab.creatinine');
    expect(visibleKeys({ ...base, 'dx.kidney_tests': v(true) }, adult('male'))).toContain('lab.creatinine');
  });

  it('diabetes + CKD = DKD profile, no stop: both the diabetes and the kidney questions are asked', () => {
    const answers = { ...step1(true), ...dx('ckd') };
    const p = progress(schema, answers, adult('male'));
    expect(p.profiles).toEqual(['diabetes', 'ckd', 'dkd']);
    expect(p.stops).toEqual([]);
    const keys = visibleKeys(answers, adult('male'));
    expect(keys).toContain('dm.hba1c');
    expect(keys).toContain('ckd.stage');
  });

  it('transplant: its own profile and module, with kidney labs and the complete blood count', () => {
    const answers = { ...step1(false), ...dx('transplant') };
    const p = progress(schema, answers, adult('female'));
    expect(p.profiles).toEqual(['transplant']);
    expect(p.stops).toEqual([]);
    const keys = visibleKeys(answers, adult('female'));
    for (const k of ['tx.date', 'tx.dialysis_now', 'tx.immuno_drugs', 'tx.rejection', 'lab.creatinine', 'lab.hemoglobin', 'lab.wbc', 'lab.platelets', 'lab.neutrophils', 'lab.lymphocytes']) {
      expect(keys).toContain(k);
    }
  });

  it('cholesterol is asked only with BMI ≥ 25 (WHO overweight), for every patient', () => {
    const base = { ...step1(false), ...dx('stones') };
    expect(visibleKeys(base, adult('male'))).not.toContain('core.cholesterol'); // 170 cm, 70 kg → 24.2
    expect(visibleKeys({ ...base, 'core.weight': v(80) }, adult('male'))).toContain('core.cholesterol'); // 27.7
  });

  it('blood pressure is one required choice of four ranges, with no "Bilmirəm"', () => {
    const bp = schema.fields.find((f) => f.key === 'gn.blood_pressure_sys');
    expect(bp).toMatchObject({ kind: 'single_choice', requirement: 'required_for_plan', allowUnknown: false });
    expect(bp?.kind === 'single_choice' && bp.options.map((o) => o.label)).toEqual(['140-dan aşağı', '140–159', '160–179', '180 və yuxarı']);
    expect(schema.fields.some((f) => f.key === 'gn.blood_pressure_dia')).toBe(false);
  });

  it('CKD + kidney stones: both profiles and modules, no question twice (CLAUDE.md §7)', () => {
    const answers = { ...step1(false), ...dx('ckd', 'stones') };
    const p = progress(schema, answers, adult('female'));
    expect(p.profiles).toEqual(['ckd', 'stones']);
    expect(p.stops).toEqual([]);
    const keys = visibleKeys(answers, adult('female'));
    expect(keys).toContain('ckd.stage');
    expect(keys).toContain('stones.type');
    expect(keys.filter((k) => k === 'lab.calcium')).toHaveLength(1);
  });

  it.each([
    [['peritoneal_dialysis'], 'peritoneal_dialysis', 'out_of_scope'],
    [['unsure'], 'unsure_diagnosis', 'requires_clinician_review'],
    [['stones', 'peritoneal_dialysis'], 'peritoneal_dialysis', 'out_of_scope'],
  ])('%j → stop %s (%s), no plan', (combo, key, status) => {
    const p = progress(schema, { ...step1(false), ...dx(...combo) }, adult('male'));
    expect(p.stops).toContainEqual(expect.objectContaining({ key, status }));
    expect(p.complete).toBe(false);
  });

  it.each([[['ckd', 'hemodialysis']], [['hemodialysis', 'peritoneal_dialysis']], [['ckd', 'stones', 'glomerular']]])(
    '%j → no combination is a conflict (K2b, owner 2026-12-01)',
    (combo) => {
      const p = progress(schema, { ...step1(true), ...dx(...combo) }, adult('male'));
      expect(p.stops.map((st) => st.status)).not.toContain('conflicting_data');
    },
  );

  it('"Böyrək xəstəliyim yoxdur" cannot be picked with another diagnosis', () => {
    expect(validateAnswers(schema, dx('none', 'ckd')).map((e) => ({ ...e, message: localize(e.message, 'az') }))).toEqual([
      { field: 'dx.conditions', message: '"Böyrək xəstəliyim yoxdur" başqa variantla birlikdə seçilə bilməz' },
    ]);
    expect(validateAnswers(schema, dx('ckd', 'stones', 'hemodialysis'))).toEqual([]);
  });

  it('no kidney disease and no diabetes → out_of_scope; with diabetes → no stop', () => {
    const p = progress(schema, { ...step1(false), ...dx('none') }, adult('male'));
    expect(p.stops.map((st) => st.key)).toEqual(['no_supported_pathway']);
    const dm = progress(schema, { ...step1(true), ...dx('none'), 'dx.kidney_tests': v(false) }, adult('male'));
    expect(dm.stops).toEqual([]);
    expect(dm.profiles).toEqual(['diabetes']);
  });

  it('pregnancy, lactation and children → no plan (CLAUDE.md §2)', () => {
    const answers = { ...step1(false), ...dx('stones') };
    expect(progress(schema, { ...answers, 'core.pregnant': v(true) }, adult('female')).stops[0]?.key).toBe('pregnancy');
    expect(progress(schema, { ...answers, 'core.lactating': v(true) }, adult('female')).stops[0]?.key).toBe('lactation');
    expect(progress(schema, answers, { 'core.sex': v('male'), 'core.age': v(15) }).stops[0]?.key).toBe('child');
  });
});

describe('intake v10: prediabetes (owner decision 2026-12-13)', () => {
  it('asked only without diabetes; opens the prediabetes profile, never a pathway on its own', () => {
    const field = schema.fields.find((f) => f.key === 'core.prediabetes');
    expect(field).toMatchObject({ kind: 'yes_no', when: { field: 'core.has_diabetes', equals: false } });
    expect(schema.profiles.find((p) => p.key === 'prediabetes')).toMatchObject({ when: { field: 'core.prediabetes', equals: true } });
  });
});

describe('intake v10: transplant protocol (owner decisions 2026-12-14)', () => {
  const tx = (more: Answers): Answers => ({ ...adult('male'), 'core.has_diabetes': v(false), ...dx('transplant'), ...more });

  it('dialysis after transplant opens the hemodialysis profile; NODAT opens diabetes', () => {
    expect(progress(schema, tx({ 'tx.dialysis_now': v(true) })).profiles).toEqual(expect.arrayContaining(['transplant', 'hemodialysis']));
    expect(progress(schema, tx({ 'tx.dialysis_now': v(false), 'tx.nodat': v(true) })).profiles).toEqual(expect.arrayContaining(['transplant', 'diabetes']));
    expect(progress(schema, tx({ 'tx.dialysis_now': v(false) })).profiles).not.toContain('diabetes');
  });

  it('edema + dyspnea or edema + less urine stops the plan for the doctor; edema alone does not', () => {
    const stops = (a: Answers) => progress(schema, tx(a)).stops.map((s) => s.key);
    expect(stops({ 'tx.edema': v(true), 'tx.dyspnea': v(true) })).toContain('tx_edema_dyspnea');
    expect(stops({ 'tx.edema': v(true), 'tx.urine_decreased': v(true) })).toContain('tx_edema_low_urine');
    expect(stops({ 'tx.edema': v(true), 'tx.dyspnea': v(false), 'tx.urine_decreased': v(false) })).toEqual([]);
  });

  it('dyspnea is asked only with edema; NODAT only without diabetes', () => {
    expect(visibleKeys(tx({}), {})).not.toContain('tx.dyspnea');
    expect(visibleKeys(tx({ 'tx.edema': v(true) }), {})).toContain('tx.dyspnea');
    expect(visibleKeys(tx({ 'core.has_diabetes': v(true) }), {})).not.toContain('tx.nodat');
  });
});

describe('intake v10: heart failure question for stones (owner 2026-12-20)', () => {
  it('is asked in the stones module', () => {
    const stones = schema.modules.find((m) => m.key === 'stones');
    expect(stones?.pages.flatMap((p) => p.fields)).toContain('stones.heart_failure');
    expect(schema.fields.find((f) => f.key === 'stones.heart_failure')).toMatchObject({ kind: 'yes_no', allowUnknown: true });
  });
});
