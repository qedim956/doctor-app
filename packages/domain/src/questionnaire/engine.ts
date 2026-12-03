import type { StopState } from '../safety.js';
import { calcBmi } from '../bmi.js';
import {
  DERIVED_BMI,
  type Answer,
  type Answers,
  type Condition,
  type Field,
  MAX_FIELDS_PER_PAGE,
  type QuestionnaireSchema,
  questionnaireSchemaDoc,
} from './schema.js';

// ---------- definition (load-time checks) ----------

export class QuestionnaireDefinitionError extends Error {
  constructor(readonly problems: string[]) {
    super(`Invalid questionnaire definition:\n- ${problems.join('\n- ')}`);
  }
}

function referencedFields(c: Condition): string[] {
  if ('all' in c) return c.all.flatMap(referencedFields);
  if ('any' in c) return c.any.flatMap(referencedFields);
  if ('not' in c) return referencedFields(c.not);
  if ('profile' in c) return [];
  return [c.field];
}

function referencedProfiles(c: Condition): string[] {
  if ('all' in c) return c.all.flatMap(referencedProfiles);
  if ('any' in c) return c.any.flatMap(referencedProfiles);
  if ('not' in c) return referencedProfiles(c.not);
  if ('profile' in c) return [c.profile];
  return [];
}

/**
 * Parse + check the questionnaire rules that can be checked statically.
 * Errors make the definition unusable; warnings are shown at release time.
 */
export function defineQuestionnaire(input: unknown): { schema: QuestionnaireSchema; warnings: string[] } {
  const parsed = questionnaireSchemaDoc.safeParse(input);
  if (!parsed.success) {
    throw new QuestionnaireDefinitionError(
      parsed.error.issues.map((i) => `${i.path.join('.') || '(root)'}: ${i.message}`),
    );
  }
  const schema = parsed.data;
  const problems: string[] = [];
  const warnings: string[] = [];

  const dupes = (keys: string[], what: string) => {
    const seen = new Set<string>();
    for (const k of keys) {
      if (seen.has(k)) problems.push(`duplicate ${what} "${k}"`);
      seen.add(k);
    }
  };
  dupes(schema.fields.map((f) => f.key), 'field');
  dupes(schema.modules.map((m) => m.key), 'module');
  dupes(schema.profiles.map((p) => p.key), 'profile');
  dupes(schema.stops.map((s) => s.key), 'stop');

  const fields = new Map(schema.fields.map((f) => [f.key, f]));
  const profileOrder = new Map(schema.profiles.map((p, i) => [p.key, i]));

  // Flow position of every asked field; system fields are known up front (-1).
  const position = new Map<string, number>();
  for (const f of schema.fields) if (f.kind === 'system') position.set(f.key, -1);
  for (const f of schema.fields) {
    if (f.kind === 'system' && f.source === 'derived.bmi' && f.key !== DERIVED_BMI.field) {
      problems.push(`derived.bmi must use the key "${DERIVED_BMI.field}" (got "${f.key}")`);
    }
  }
  let pos = 0;
  for (const m of schema.modules) {
    for (const [pi, p] of m.pages.entries()) {
      if (p.fields.length > MAX_FIELDS_PER_PAGE) {
        problems.push(`module "${m.key}" page ${pi + 1}: ${p.fields.length} fields (max ${MAX_FIELDS_PER_PAGE})`);
      }
      for (const fk of p.fields) {
        const f = fields.get(fk);
        if (!f) problems.push(`module "${m.key}" uses unknown field "${fk}"`);
        else if (f.kind === 'system') problems.push(`system field "${fk}" must not be placed on a page`);
        else if (position.has(fk)) problems.push(`field "${fk}" is asked more than once (§6.1.3)`);
        else position.set(fk, pos++);
      }
    }
  }
  for (const f of schema.fields) {
    if (f.kind !== 'system' && !position.has(f.key)) problems.push(`field "${f.key}" is not on any page`);
  }

  // Fields a profile depends on (directly or through earlier profiles).
  const profileFields = new Map<string, string[]>();
  for (const [i, p] of schema.profiles.entries()) {
    const deps = referencedFields(p.when);
    for (const ref of referencedProfiles(p.when)) {
      const at = profileOrder.get(ref);
      if (at === undefined) problems.push(`profile "${p.key}" references unknown profile "${ref}"`);
      else if (at >= i) problems.push(`profile "${p.key}" must come after profile "${ref}" it depends on`);
      else deps.push(...(profileFields.get(ref) ?? []));
    }
    profileFields.set(p.key, deps);
  }

  /** Every field a condition depends on must be answered earlier in the flow. */
  const checkCondition = (c: Condition, where: string, before: number) => {
    const deps = [...referencedFields(c)];
    for (const ref of referencedProfiles(c)) {
      if (!profileOrder.has(ref)) problems.push(`${where} references unknown profile "${ref}"`);
      else deps.push(...(profileFields.get(ref) ?? []));
    }
    for (const fk of deps) {
      const p = position.get(fk);
      if (p === undefined) problems.push(`${where} references unknown field "${fk}"`);
      else if (p >= before) problems.push(`${where} depends on "${fk}", which is asked later`);
    }
  };

  for (const p of schema.profiles) checkCondition(p.when, `profile "${p.key}"`, Number.POSITIVE_INFINITY);
  for (const s of schema.stops) checkCondition(s.when, `stop "${s.key}"`, Number.POSITIVE_INFINITY);
  for (const m of schema.modules) {
    const first = Math.min(...m.pages.flatMap((p) => p.fields.map((fk) => position.get(fk) ?? Infinity)));
    if (m.when) checkCondition(m.when, `module "${m.key}"`, first);
  }
  for (const f of schema.fields) {
    if (f.when) checkCondition(f.when, `field "${f.key}"`, position.get(f.key) ?? Infinity);
    if (f.requiredWhen) checkCondition(f.requiredWhen, `field "${f.key}" requiredWhen`, position.get(f.key) ?? Infinity);
    if ((f.kind === 'single_choice' || f.kind === 'multi_choice')) {
      dupes(f.options.map((o) => o.value), `option in "${f.key}"`);
    }
    if (f.kind === 'number' && f.min !== undefined && f.max !== undefined && f.min > f.max) {
      problems.push(`field "${f.key}": min > max`);
    }
    if (f.kind !== 'system' && f.usedByRules.length === 0) {
      warnings.push(`field "${f.key}" is not used by any rule (§6.1.1)`);
    }
    if (f.todo) warnings.push(`field "${f.key}": ${f.todo}`);
  }
  for (const s of schema.stops) if (s.todo) warnings.push(`stop "${s.key}": ${s.todo}`);

  if (problems.length > 0) throw new QuestionnaireDefinitionError(problems);
  return { schema, warnings };
}

// ---------- runtime ----------

/** Values known from outside the questionnaire: patient record (system fields) and labs. */
export type KnownValues = Record<string, Answer>;

/** BMI (kg/m², 1 decimal) from the height and weight answers; undefined while either is missing. */
export function derivedBmi(answers: Answers, known: KnownValues = {}): number | undefined {
  const num = (k: string) => {
    const a = known[k] ?? answers[k];
    return a && 'value' in a && typeof a.value === 'number' && a.value > 0 ? a.value : undefined;
  };
  const h = num(DERIVED_BMI.heightCm);
  const w = num(DERIVED_BMI.weightKg);
  return h && w ? Math.round(calcBmi(w, h) * 10) / 10 : undefined;
}

function valueOf(key: string, answers: Answers, known: KnownValues) {
  if (key === DERIVED_BMI.field) return derivedBmi(answers, known);
  const a = known[key] ?? answers[key];
  return a && 'value' in a ? a.value : undefined;
}

export function evaluate(
  c: Condition,
  answers: Answers,
  known: KnownValues = {},
  profiles: ReadonlySet<string> = new Set(),
): boolean {
  if ('all' in c) return c.all.every((x) => evaluate(x, answers, known, profiles));
  if ('any' in c) return c.any.some((x) => evaluate(x, answers, known, profiles));
  if ('not' in c) return !evaluate(c.not, answers, known, profiles);
  if ('profile' in c) return profiles.has(c.profile);

  const v = valueOf(c.field, answers, known);
  if (v === undefined) return false; // unanswered or "Bilmirəm": the condition is not met
  if ('equals' in c) return v === c.equals;
  if ('in' in c) return (typeof v === 'string' || typeof v === 'number') && c.in.includes(v);
  if ('includes' in c) return Array.isArray(v) ? v.includes(c.includes) : v === c.includes;
  if ('gte' in c) return typeof v === 'number' && v >= c.gte;
  return typeof v === 'number' && v < c.lt;
}

export function activeProfiles(schema: QuestionnaireSchema, answers: Answers, known: KnownValues = {}): string[] {
  const active = new Set<string>();
  for (const p of schema.profiles) if (evaluate(p.when, answers, known, active)) active.add(p.key);
  return [...active];
}

export type VisiblePage = {
  moduleKey: string;
  moduleTitle: string;
  title?: string;
  /** Stable position in the definition (module order, page order): survives pages hiding. */
  position: { module: number; page: number };
  fields: Field[];
};

/**
 * Pages the patient must see now, in order. Hidden: modules/fields whose condition is
 * false (§6.1.4), system fields, and lab fields whose value is already known (§6.1.5).
 */
export function visiblePages(schema: QuestionnaireSchema, answers: Answers, known: KnownValues = {}): VisiblePage[] {
  const profiles = new Set(activeProfiles(schema, answers, known));
  const fields = new Map(schema.fields.map((f) => [f.key, f]));
  const pages: VisiblePage[] = [];

  for (const [mi, m] of schema.modules.entries()) {
    if (m.when && !evaluate(m.when, answers, known, profiles)) continue;
    for (const [pi, p] of m.pages.entries()) {
      const visible = p.fields
        .map((fk) => fields.get(fk))
        .filter((f): f is Field => f !== undefined)
        .filter((f) => !(f.kind === 'lab' && known[f.key]))
        .filter((f) => !f.when || evaluate(f.when, answers, known, profiles));
      if (visible.length > 0) {
        pages.push({ moduleKey: m.key, moduleTitle: m.title, title: p.title, position: { module: mi, page: pi }, fields: visible });
      }
    }
  }
  return pages;
}

export type AnswerProblem = { field: string; message: string };

/** Type/range check of one answer against its field. null = valid. */
export function checkAnswer(field: Field, answer: Answer): string | null {
  if ('unknown' in answer) return field.allowUnknown ? null : '"Bilmirəm" bu sual üçün mümkün deyil';
  const v = answer.value;
  switch (field.kind) {
    case 'system':
      return 'Bu sahə sistem tərəfindən doldurulur';
    case 'single_choice':
      return typeof v === 'string' && field.options.some((o) => o.value === v) ? null : 'Variantlardan birini seçin';
    case 'multi_choice': {
      if (
        !Array.isArray(v) ||
        v.length === 0 ||
        new Set(v).size !== v.length ||
        !v.every((x) => field.options.some((o) => o.value === x))
      ) {
        return 'Variantlardan seçin';
      }
      const exclusive = field.options.find((o) => o.exclusive && v.includes(o.value));
      return exclusive && v.length > 1 ? `"${exclusive.label}" başqa variantla birlikdə seçilə bilməz` : null;
    }
    case 'yes_no':
      return typeof v === 'boolean' ? null : 'Bəli və ya xeyr seçin';
    case 'text':
      return typeof v === 'string' && v.trim().length > 0 && v.length <= field.maxLength
        ? null
        : `Mətn 1–${field.maxLength} simvol olmalıdır`;
    case 'date':
      return typeof v === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(v) && !Number.isNaN(Date.parse(v))
        ? null
        : 'Tarix düzgün deyil';
    case 'lab':
      // Exact values are lab results (labs module); here only an approximate choice is stored.
      if (typeof v === 'number') return 'Dəqiq nəticə analizlər bölməsinə yazılır';
      return typeof v === 'string' && (field.approximateOptions ?? []).some((o) => o.value === v)
        ? null
        : 'Variantlardan birini seçin';
    case 'number': {
      if (typeof v !== 'number' || !Number.isFinite(v)) return 'Rəqəm daxil edin';
      if (field.integer && !Number.isInteger(v)) return 'Tam ədəd daxil edin';
      if (field.min !== undefined && v < field.min) return `Ən azı ${field.min}`;
      if (field.max !== undefined && v > field.max) return `Ən çox ${field.max}`;
      return null;
    }
  }
}

/** Validate a (partial) set of answers, e.g. a draft save. Unanswered fields are fine here. */
export function validateAnswers(schema: QuestionnaireSchema, answers: Answers): AnswerProblem[] {
  const fields = new Map(schema.fields.map((f) => [f.key, f]));
  const problems: AnswerProblem[] = [];
  for (const [key, answer] of Object.entries(answers)) {
    const field = fields.get(key);
    const message = field ? checkAnswer(field, answer) : 'Naməlum sual';
    if (message) problems.push({ field: key, message });
  }
  return problems;
}

export type Progress = {
  /** Visible, askable fields (what the progress bar counts). */
  total: number;
  answered: number;
  /** Visible required_for_plan fields with no answer yet. */
  requiredMissing: string[];
  /** Required fields answered "Bilmirəm": the rules engine reports them as missing_inputs. */
  requiredUnknown: string[];
  profiles: string[];
  /** Active stops: no plan, show the message and refer to the doctor. */
  stops: Array<{ key: string; status: StopState; message: string }>;
  /** Every required field answered (possibly "Bilmirəm") and no stop. */
  complete: boolean;
};

export function progress(schema: QuestionnaireSchema, answers: Answers, known: KnownValues = {}): Progress {
  const fields = visiblePages(schema, answers, known).flatMap((p) => p.fields);
  const has = (k: string) => answers[k] !== undefined || known[k] !== undefined;
  const profiles = activeProfiles(schema, answers, known);
  const profileSet = new Set(profiles);
  const required = fields.filter(
    (f) =>
      f.requirement === 'required_for_plan' ||
      (f.requiredWhen !== undefined && evaluate(f.requiredWhen, answers, known, profileSet)),
  );
  const stops = schema.stops
    .filter((s) => evaluate(s.when, answers, known, profileSet))
    .map((s) => ({ key: s.key, status: s.status, message: s.message }));
  const requiredMissing = required.filter((f) => !has(f.key)).map((f) => f.key);

  return {
    total: fields.length,
    answered: fields.filter((f) => has(f.key)).length,
    requiredMissing,
    requiredUnknown: required
      .filter((f) => {
        const a = answers[f.key];
        return a !== undefined && 'unknown' in a;
      })
      .map((f) => f.key),
    profiles,
    stops,
    complete: requiredMissing.length === 0 && stops.length === 0,
  };
}
