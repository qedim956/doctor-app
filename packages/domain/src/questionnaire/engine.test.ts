import { describe, expect, it } from 'vitest';
import {
  activeProfiles,
  checkAnswer,
  defineQuestionnaire,
  derivedBmi,
  evaluate,
  progress,
  QuestionnaireDefinitionError,
  validateAnswers,
  visiblePages,
} from './engine.js';
import { type Answers, fieldSchema } from './schema.js';
import { localize } from '../text.js';

// A small NON-clinical test definition: only the mechanics are under test here.
const base = () => ({
  key: 'test_intake',
  version: 1,
  title: 'Test',
  status: 'draft' as const,
  source: 'unit test',
  profiles: [
    { key: 'dm', title: 'Diabet', when: { field: 'core.has_diabetes', equals: true } },
    { key: 'kidney', title: 'Böyrək', when: { field: 'dx.main', in: ['ckd', 'hd'] } },
    { key: 'dkd', title: 'DKD', when: { all: [{ profile: 'dm' }, { profile: 'kidney' }] } },
  ],
  stops: [{ key: 'pregnant', status: 'out_of_scope', when: { field: 'core.pregnant', equals: true }, message: 'Həkimə müraciət edin' }],
  fields: [
    { key: 'core.sex', label: 'Cins', kind: 'system', source: 'patient.sex', requirement: 'required_for_plan', usedByRules: ['r'] },
    { key: 'core.weight', label: 'Çəki', kind: 'number', unit: 'kg', min: 20, max: 300, requirement: 'required_for_plan', usedByRules: ['r'] },
    { key: 'core.pregnant', label: 'Hamiləsiniz?', kind: 'yes_no', requirement: 'required_for_plan', usedByRules: ['r'], when: { field: 'core.sex', equals: 'female' } },
    { key: 'core.has_diabetes', label: 'Diabetiniz var?', kind: 'yes_no', allowUnknown: true, requirement: 'required_for_plan', usedByRules: ['r'] },
    {
      key: 'dx.main', label: 'Əsas diaqnoz', kind: 'single_choice', requirement: 'required_for_plan', usedByRules: ['r'],
      options: [{ value: 'ckd', label: 'CKD' }, { value: 'hd', label: 'HD' }, { value: 'stones', label: 'Daş' }],
    },
    { key: 'dm.hba1c', label: 'HbA1c', kind: 'number', unit: '%', requirement: 'required_for_plan', usedByRules: ['r'], allowUnknown: true },
    { key: 'kidney.creatinine', label: 'Kreatinin', kind: 'lab', labType: 'creatinine', requirement: 'required_for_plan', usedByRules: ['r'] },
    { key: 'kidney.potassium', label: 'Kalium', kind: 'lab', labType: 'potassium', requirement: 'improves_plan', usedByRules: ['r'] },
    { key: 'stones.episodes', label: 'Daş epizodları', kind: 'number', integer: true, min: 0, requirement: 'required_for_plan', usedByRules: [] },
  ],
  modules: [
    { key: 'core', title: 'Ümumi', pages: [{ fields: ['core.weight', 'core.pregnant', 'core.has_diabetes'] }] },
    { key: 'dx', title: 'Diaqnoz', pages: [{ fields: ['dx.main'] }] },
    { key: 'diabetes', title: 'Diabet', when: { profile: 'dm' }, pages: [{ fields: ['dm.hba1c'] }] },
    { key: 'kidney', title: 'Böyrək', when: { profile: 'kidney' }, pages: [{ fields: ['kidney.creatinine', 'kidney.potassium'] }] },
    { key: 'stones', title: 'Daş', when: { field: 'dx.main', equals: 'stones' }, pages: [{ fields: ['stones.episodes'] }] },
  ],
});

const def = () => defineQuestionnaire(base()).schema;
const v = (value: string | number | boolean | string[]) => ({ value });
const female = { 'core.sex': v('female') };
const male = { 'core.sex': v('male') };

function problemsOf(input: unknown): string[] {
  try {
    defineQuestionnaire(input);
    return [];
  } catch (e) {
    if (e instanceof QuestionnaireDefinitionError) return e.problems;
    throw e;
  }
}

/** Message in Azerbaijani: tests read the user-facing text. */
const az = (m: string | null) => (m === null ? null : localize(m, 'az'));

describe('defineQuestionnaire: static rules of §6.1', () => {
  it('accepts a valid definition and warns about fields not used by any rule', () => {
    const { warnings } = defineQuestionnaire(base());
    expect(warnings).toEqual(['field "stones.episodes" is not used by any rule (§6.1.1)']);
  });

  it('rejects a field asked twice (§6.1.3)', () => {
    const d = base();
    d.modules[2].pages[0].fields.push('core.weight');
    expect(problemsOf(d)).toContain('field "core.weight" is asked more than once (§6.1.3)');
  });

  it('rejects more than 6 fields on one page', () => {
    const d = base();
    d.fields.push(
      ...['a', 'b', 'c', 'd', 'e', 'f', 'g'].map((k) => ({
        key: `x.${k}`, label: k, kind: 'yes_no' as const, requirement: 'optional' as const, usedByRules: ['r'],
      })),
    );
    d.modules.push({ key: 'x', title: 'X', pages: [{ fields: ['a', 'b', 'c', 'd', 'e', 'f', 'g'].map((k) => `x.${k}`) }] });
    expect(problemsOf(d)).toContain('module "x" page 1: 7 fields (max 6)');
  });

  it('rejects a condition that depends on a later question', () => {
    const d = base();
    d.modules[0].pages[0].fields = ['core.has_diabetes', 'core.weight', 'core.pregnant'];
    d.fields[1] = { ...d.fields[1], when: { field: 'dx.main', equals: 'ckd' } } as (typeof d.fields)[number];
    expect(problemsOf(d)).toContain('field "core.weight" depends on "dx.main", which is asked later');
  });

  it('rejects a module shown by a profile whose inputs come later', () => {
    const d = base();
    d.modules = [d.modules[2], ...d.modules.filter((_, i) => i !== 2)]; // diabetes module first
    expect(problemsOf(d)).toContain('module "diabetes" depends on "core.has_diabetes", which is asked later');
  });

  it('rejects a condition on an unknown field', () => {
    const d = base();
    d.profiles.push({ key: 'ghost', title: 'G', when: { field: 'nope', equals: 1 } });
    expect(problemsOf(d)).toContain('profile "ghost" references unknown field "nope"');
  });

  it('rejects a system field placed on a page (it is never asked)', () => {
    const d = base();
    d.modules[0].pages[0].fields.push('core.sex');
    expect(problemsOf(d)).toContain('system field "core.sex" must not be placed on a page');
  });

  it('rejects a field that is not on any page', () => {
    const d = base();
    d.modules = d.modules.filter((m) => m.key !== 'stones');
    expect(problemsOf(d)).toContain('field "stones.episodes" is not on any page');
  });

  it('an approved definition needs approvedBy and approvedAt', () => {
    expect(problemsOf({ ...base(), status: 'approved' })).toContain('status: approved schema needs approvedBy and approvedAt');
    expect(problemsOf({ ...base(), status: 'approved', approvedBy: 'Dr. X', approvedAt: '2026-12-01' })).toEqual([]);
  });
});

describe('profiles and visibility (§6.1.4)', () => {
  it('a non-diabetic stone patient never sees diabetes or kidney questions', () => {
    const schema = def();
    const answers: Answers = { 'core.has_diabetes': v(false), 'dx.main': v('stones') };
    const keys = visiblePages(schema, answers, male).flatMap((p) => p.fields.map((f) => f.key));
    expect(keys).toEqual(['core.weight', 'core.has_diabetes', 'dx.main', 'stones.episodes']);
  });

  it('diabetes + CKD → dm, kidney and dkd profiles; each shared question once', () => {
    const schema = def();
    const answers: Answers = { 'core.has_diabetes': v(true), 'dx.main': v('ckd') };
    expect(activeProfiles(schema, answers, male)).toEqual(['dm', 'kidney', 'dkd']);
    const keys = visiblePages(schema, answers, male).flatMap((p) => p.fields.map((f) => f.key));
    expect(keys).toEqual(['core.weight', 'core.has_diabetes', 'dx.main', 'dm.hba1c', 'kidney.creatinine', 'kidney.potassium']);
    expect(new Set(keys).size).toBe(keys.length);
  });

  it('"Bilmirəm" for diabetes does not open the diabetes module', () => {
    const schema = def();
    expect(activeProfiles(schema, { 'core.has_diabetes': { unknown: true } }, male)).toEqual([]);
  });

  it('pregnancy question only for women (system field from the patient record)', () => {
    const schema = def();
    const has = (known: Answers) =>
      visiblePages(schema, {}, known).some((p) => p.fields.some((f) => f.key === 'core.pregnant'));
    expect(has(female)).toBe(true);
    expect(has(male)).toBe(false);
  });

  it('a lab already in the labs module is not asked again (§6.1.5)', () => {
    const schema = def();
    const answers: Answers = { 'core.has_diabetes': v(false), 'dx.main': v('ckd') };
    const known = { ...male, 'kidney.creatinine': v(150) };
    const keys = visiblePages(schema, answers, known).flatMap((p) => p.fields.map((f) => f.key));
    expect(keys).not.toContain('kidney.creatinine');
    expect(keys).toContain('kidney.potassium');
  });
});

describe('answers', () => {
  const schema = def();
  const field = (k: string) => {
    const f = schema.fields.find((x) => x.key === k);
    if (!f) throw new Error(k);
    return f;
  };

  it.each([
    ['core.weight', v(72.5), null],
    ['core.weight', v(10), 'Ən azı 20'],
    ['core.weight', v('72'), 'Rəqəm daxil edin'],
    ['stones.episodes', v(1.5), 'Tam ədəd daxil edin'],
    ['dx.main', v('ckd'), null],
    ['dx.main', v('flu'), 'Variantlardan birini seçin'],
    ['core.has_diabetes', { unknown: true }, null],
    ['core.weight', { unknown: true }, '"Bilmirəm" bu sual üçün mümkün deyil'],
    ['core.sex', v('female'), 'Bu sahə sistem tərəfindən doldurulur'],
    ['kidney.creatinine', v(1.2), 'Dəqiq nəticə analizlər bölməsinə yazılır'],
  ] as const)('%s %j → %s', (key, answer, expected) => {
    expect(az(checkAnswer(field(key), answer))).toBe(expected);
  });

  it('validateAnswers flags unknown keys and bad values, accepts a partial draft', () => {
    expect(validateAnswers(schema, { 'core.weight': v(70) })).toEqual([]);
    expect(validateAnswers(schema, { 'nope': v(1), 'core.weight': v(5) }).map((e) => ({ ...e, message: az(e.message) }))).toEqual([
      { field: 'nope', message: 'Naməlum sual' },
      { field: 'core.weight', message: 'Ən azı 20' },
    ]);
  });
});

describe('progress', () => {
  const schema = def();

  it('counts visible fields and lists missing required ones', () => {
    const p = progress(schema, { 'core.weight': v(70), 'core.has_diabetes': v(true) }, male);
    expect(p).toMatchObject({ total: 4, answered: 2, requiredMissing: ['dx.main', 'dm.hba1c'], complete: false });
  });

  it('complete when every required field is answered; "Bilmirəm" is reported separately', () => {
    const answers: Answers = {
      'core.weight': v(70),
      'core.has_diabetes': v(true),
      'dx.main': v('stones'),
      'dm.hba1c': { unknown: true },
      'stones.episodes': v(2),
    };
    const p = progress(schema, answers, male);
    expect(p.complete).toBe(true);
    expect(p.requiredUnknown).toEqual(['dm.hba1c']);
    expect(p.profiles).toEqual(['dm']);
  });

  it('requiredWhen: the same field is required in one profile and optional in another (§6.5)', () => {
    const d = base();
    const potassium = d.fields.find((f) => f.key === 'kidney.potassium');
    if (!potassium) throw new Error('fixture');
    Object.assign(potassium, { requiredWhen: { field: 'dx.main', equals: 'hd' } });
    const schema = defineQuestionnaire(d).schema;
    const common: Answers = { 'core.weight': v(70), 'core.has_diabetes': v(false) };

    expect(progress(schema, { ...common, 'dx.main': v('ckd') }, male).requiredMissing).toEqual(['kidney.creatinine']);
    expect(progress(schema, { ...common, 'dx.main': v('hd') }, male).requiredMissing).toEqual([
      'kidney.creatinine',
      'kidney.potassium',
    ]);
  });

  it('a stop (e.g. pregnancy) blocks the plan even when everything is answered', () => {
    const answers: Answers = {
      'core.weight': v(60),
      'core.pregnant': v(true),
      'core.has_diabetes': v(false),
      'dx.main': v('stones'),
      'stones.episodes': v(0),
    };
    const p = progress(schema, answers, female);
    expect(p.stops).toEqual([{ key: 'pregnant', status: 'out_of_scope', message: 'Həkimə müraciət edin' }]);
    expect(p.complete).toBe(false);
  });

  it('answers to fields that became hidden are ignored, not deleted', () => {
    const answers: Answers = { 'core.has_diabetes': v(false), 'dm.hba1c': v(7.1) };
    const p = progress(schema, answers, male);
    expect(p.total).toBe(3); // weight, has_diabetes, dx.main
    expect(answers['dm.hba1c']).toBeDefined();
  });
});

describe('evaluate', () => {
  it('unanswered / unknown never satisfy a condition, so nothing is shown by accident', () => {
    expect(evaluate({ field: 'a', equals: true }, {})).toBe(false);
    expect(evaluate({ field: 'a', equals: true }, { a: { unknown: true } })).toBe(false);
    expect(evaluate({ not: { field: 'a', equals: true } }, {})).toBe(true);
  });

  it('includes works for multi-choice, gte/lt for numbers', () => {
    expect(evaluate({ field: 'm', includes: 'x' }, { m: v(['x', 'y']) })).toBe(true);
    expect(evaluate({ field: 'n', gte: 18 }, { n: v(18) })).toBe(true);
    expect(evaluate({ field: 'n', lt: 18 }, { n: v(18) })).toBe(false);
  });
});

describe('checkAnswer: exclusive multi-choice option', () => {
  const field = fieldSchema.parse({
    key: 'dx.conditions',
    label: 'Diaqnozlar',
    kind: 'multi_choice',
    requirement: 'required_for_plan',
    options: [
      { value: 'ckd', label: 'CKD' },
      { value: 'stones', label: 'Daş' },
      { value: 'none', label: 'Yoxdur', exclusive: true },
    ],
  });

  it('allows several normal options or the exclusive one alone', () => {
    expect(checkAnswer(field, { value: ['ckd', 'stones'] })).toBeNull();
    expect(checkAnswer(field, { value: ['none'] })).toBeNull();
  });

  it('rejects the exclusive option with another one, and an empty selection', () => {
    expect(az(checkAnswer(field, { value: ['none', 'ckd'] }))).toBe('"Yoxdur" başqa variantla birlikdə seçilə bilməz');
    expect(az(checkAnswer(field, { value: [] }))).toBe('Variantlardan seçin');
  });
});

describe('checkAnswer: approximate lab answer', () => {
  const lab = fieldSchema.parse({
    key: 'lab.potassium',
    label: 'Kalium',
    kind: 'lab',
    labType: 'potassium',
    requirement: 'improves_plan',
    allowUnknown: true,
    approximateOptions: [
      { value: 'told_normal', label: 'Normal deyiblər' },
      { value: 'told_high', label: 'Yüksək deyiblər' },
    ],
  });

  it('accepts one of the approximate options and "Bilmirəm"', () => {
    expect(checkAnswer(lab, { value: 'told_high' })).toBeNull();
    expect(checkAnswer(lab, { unknown: true })).toBeNull();
  });

  it('rejects an exact number here (it belongs to the labs module) and unknown options', () => {
    expect(az(checkAnswer(lab, { value: 4.5 }))).toBe('Dəqiq nəticə analizlər bölməsinə yazılır');
    expect(az(checkAnswer(lab, { value: 'very_high' }))).toBe('Variantlardan birini seçin');
  });
});

describe('derived BMI (owner 2026-12-03: BMI is a main indicator)', () => {
  const schema = defineQuestionnaire({
    key: 'bmi_test',
    version: 1,
    title: 'T',
    status: 'draft',
    source: 'test',
    fields: [
      { key: 'core.bmi', label: 'BMI', kind: 'system', source: 'derived.bmi', requirement: 'optional', usedByRules: ['r'] },
      { key: 'core.height', label: 'Boy', kind: 'number', unit: 'sm', requirement: 'required_for_plan', usedByRules: ['r'] },
      { key: 'core.weight', label: 'Çəki', kind: 'number', unit: 'kq', requirement: 'required_for_plan', usedByRules: ['r'] },
      { key: 'core.cholesterol', label: 'Xolesterin', kind: 'number', requirement: 'improves_plan', usedByRules: ['r'], when: { field: 'core.bmi', gte: 25 } },
    ],
    modules: [{ key: 'core', title: 'Ümumi', pages: [{ fields: ['core.height', 'core.weight'] }, { fields: ['core.cholesterol'] }] }],
  }).schema;
  const keys = (answers: Answers) => visiblePages(schema, answers).flatMap((p) => p.fields.map((f) => f.key));

  it('computes BMI from height (cm) and weight (kg); undefined while one is missing', () => {
    expect(derivedBmi({ 'core.height': v(170), 'core.weight': v(80) })).toBe(27.7);
    expect(derivedBmi({ 'core.height': v(170) })).toBeUndefined();
  });

  it('shows the cholesterol question only from BMI 25', () => {
    expect(keys({ 'core.height': v(170), 'core.weight': v(70) })).not.toContain('core.cholesterol'); // 24.2
    expect(keys({ 'core.height': v(170), 'core.weight': v(80) })).toContain('core.cholesterol'); // 27.7
    expect(keys({})).not.toContain('core.cholesterol');
  });

  it('refuses a derived.bmi field under another key', () => {
    expect(() =>
      defineQuestionnaire({
        key: 'x', version: 1, title: 'T', status: 'draft', source: 's',
        fields: [
          { key: 'core.x', label: 'BMI', kind: 'system', source: 'derived.bmi', requirement: 'optional' },
          { key: 'a', label: 'A', kind: 'yes_no', requirement: 'optional' },
        ],
        modules: [{ key: 'm', title: 'M', pages: [{ fields: ['a'] }] }],
      }),
    ).toThrow(/derived.bmi/);
  });
});
