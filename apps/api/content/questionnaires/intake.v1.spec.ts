import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import {
  type Answer,
  type Answers,
  defineQuestionnaire,
  progress,
  visiblePages,
} from '@clinic/domain';

// Questionnaire flow tests for the DRAFT intake content (plan §14.5): every profile
// combination; no irrelevant question (§6.1.4), no repeated question (§6.1.3).

const raw: unknown = JSON.parse(
  readFileSync(fileURLToPath(new URL('./intake.v1.json', import.meta.url)), 'utf8'),
);
const { schema, warnings } = defineQuestionnaire(raw);

const v = (value: string | number | boolean | string[]): Answer => ({ value });
const DIAGNOSES = schema.fields.find((f) => f.key === 'dx.main');
const diagnosisValues = DIAGNOSES?.kind === 'single_choice' ? DIAGNOSES.options.map((o) => o.value) : [];

function visibleKeys(answers: Answers, known: Answers) {
  return visiblePages(schema, answers, known).flatMap((p) => p.fields.map((f) => f.key));
}

const adult = (sex: 'male' | 'female'): Answers => ({ 'core.sex': v(sex), 'core.age': v(50) });

describe('intake v1 (draft) definition', () => {
  it('is a valid definition and is still a draft (gates K2/K2a/K2b/K20 open)', () => {
    expect(schema.status).toBe('draft');
    expect(schema.approvedBy).toBeUndefined();
  });

  it('warns for every asked field: no rules engine yet, so used_by_rules is empty (§6.1.1)', () => {
    const asked = schema.fields.filter((f) => f.kind !== 'system');
    for (const f of asked) expect(warnings).toContain(`field "${f.key}" is not used by any rule (§6.1.1)`);
  });

  it('offers exactly the diagnosis options of plan §6.2 step 2', () => {
    expect(diagnosisValues).toEqual([
      'ckd',
      'hemodialysis',
      'peritoneal_dialysis',
      'stones',
      'glomerular',
      'diabetes_only',
      'transplant',
      'unsure',
    ]);
  });
});

describe('intake v1: every combination of step 1–2 answers', () => {
  const diabetesAnswers: Array<Answer> = [v(true), v(false), { unknown: true }];

  for (const sex of ['male', 'female'] as const) {
    for (const dm of diabetesAnswers) {
      for (const dx of diagnosisValues) {
        const label = `${sex}, diabetes=${'value' in dm ? dm.value : 'unknown'}, dx=${dx}`;
        const answers: Answers = { 'core.has_diabetes': dm, 'dx.main': v(dx), 'dx.kidney_tests': v(true) };

        it(`${label}: no question twice, no irrelevant module`, () => {
          const keys = visibleKeys(answers, adult(sex));
          expect(new Set(keys).size).toBe(keys.length);

          const isDiabetic = ('value' in dm && dm.value === true) || dx === 'diabetes_only';
          if (!isDiabetic) expect(keys.filter((k) => k.startsWith('dm.'))).toEqual([]);
          if (dx !== 'stones') expect(keys.filter((k) => k.startsWith('stones.'))).toEqual([]);
          if (dx !== 'glomerular') expect(keys.filter((k) => k.startsWith('gn.'))).toEqual([]);
          if (dx !== 'ckd') expect(keys).not.toContain('ckd.stage');
          if (sex === 'male') expect(keys).not.toContain('core.pregnant');
        });
      }
    }
  }
});

describe('intake v1: profile matrix (plan §6.4)', () => {
  const step1 = (diabetes: boolean): Answers => ({
    'core.height': v(170),
    'core.weight': v(70),
    'core.allergies': { unknown: true },
    'core.activity': v('moderate'),
    'core.has_diabetes': v(diabetes),
  });

  it('non-diabetic kidney stones: core + stones only (+ calcium)', () => {
    const keys = visibleKeys({ ...step1(false), 'dx.main': v('stones') }, adult('male'));
    expect(keys.filter((k) => !k.startsWith('core.') && !k.startsWith('dx.'))).toEqual([
      'lab.calcium',
      'stones.last_episode',
      'stones.type',
      'stones.urine_24h',
      'stones.urine_ph',
      'stones.urate',
      'stones.fluid_intake',
    ]);
  });

  it('non-diabetic CKD: creatinine and potassium are required (§6.5)', () => {
    const p = progress(schema, { ...step1(false), 'dx.main': v('ckd') }, adult('male'));
    expect(p.profiles).toEqual(['ckd']);
    expect(p.requiredMissing).toEqual(['lab.creatinine', 'lab.potassium']);
  });

  it('glomerulonephritis: proteinuria becomes required, unlike in CKD (§6.5)', () => {
    const gn = progress(schema, { ...step1(false), 'dx.main': v('glomerular') }, adult('female'));
    const ckd = progress(schema, { ...step1(false), 'dx.main': v('ckd') }, adult('female'));
    expect(gn.requiredMissing).toContain('lab.proteinuria');
    expect(ckd.requiredMissing).not.toContain('lab.proteinuria');
  });

  it('a creatinine already in the labs module is not asked (§6.1.5)', () => {
    const known = { ...adult('male'), 'lab.creatinine': v(150) };
    const p = progress(schema, { ...step1(false), 'dx.main': v('ckd') }, known);
    expect(p.requiredMissing).toEqual(['lab.potassium']);
  });

  it('diabetes only: kidney labs appear only after "Böyrək analiziniz var? — Bəli"', () => {
    const base = { ...step1(true), 'dx.main': v('diabetes_only') };
    expect(visibleKeys({ ...base, 'dx.kidney_tests': v(false) }, adult('male'))).not.toContain('lab.creatinine');
    expect(visibleKeys({ ...base, 'dx.kidney_tests': v(true) }, adult('male'))).toContain('lab.creatinine');
  });

  it('diabetes + CKD = DKD profile; its module is not ready yet, so it stops with a message', () => {
    const p = progress(schema, { ...step1(true), 'dx.main': v('ckd') }, adult('male'));
    expect(p.profiles).toEqual(['diabetes', 'ckd', 'dkd']);
    expect(p.stops.map((s) => s.key)).toEqual(['module_not_ready']);
  });

  it.each([
    ['transplant', 'Bu profil üçün fərdi plan hazırlanmayıb. Həkiminizin qidalanma tövsiyələrinə əməl edin.'],
    ['unsure', 'Diaqnozunuzu dəqiqləşdirmək üçün həkiminizə və ya klinikaya müraciət edin.'],
  ])('%s → no plan, message', (dx, message) => {
    const p = progress(schema, { ...step1(false), 'dx.main': v(dx) }, adult('male'));
    expect(p.stops).toEqual([{ key: dx === 'unsure' ? 'unsure_diagnosis' : dx, message }]);
    expect(p.complete).toBe(false);
  });

  it('pregnancy, lactation and children → no plan (§6.2, §10.2)', () => {
    const answers = { ...step1(false), 'dx.main': v('stones') };
    expect(progress(schema, { ...answers, 'core.pregnant': v(true) }, adult('female')).stops[0]?.key).toBe('pregnancy');
    expect(progress(schema, { ...answers, 'core.lactating': v(true) }, adult('female')).stops[0]?.key).toBe('lactation');
    expect(progress(schema, answers, { 'core.sex': v('male'), 'core.age': v(15) }).stops[0]?.key).toBe('child');
  });
});
