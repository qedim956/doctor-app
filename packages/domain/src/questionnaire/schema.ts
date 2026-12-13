import { z } from 'zod';
import { LAB_TYPES } from '../labs.js';
import { STOP_STATES } from '../safety.js';
import { msg } from '../text.js';

// Questionnaire definition = DATA, not code (CLAUDE.md §7, §12). Versioned, with clinical
// approval metadata. The engine (engine.ts) interprets it; the content lives in JSON files.

export const FIELD_REQUIREMENTS = ['required_for_plan', 'improves_plan', 'optional'] as const;
export type FieldRequirement = (typeof FIELD_REQUIREMENTS)[number];

/**
 * Where a "system" field's value comes from: already known, so never asked again.
 * `derived.bmi` is computed by the engine from the answers to `core.height` (cm) and
 * `core.weight` (kg); its field key must be `core.bmi`.
 */
export const SYSTEM_SOURCES = ['patient.sex', 'patient.age', 'derived.bmi'] as const;

/** Field keys the engine derives from other answers. */
export const DERIVED_BMI = { field: 'core.bmi', heightCm: 'core.height', weightKg: 'core.weight' } as const;
export type SystemSource = (typeof SYSTEM_SOURCES)[number];

const key = z.string().regex(/^[a-z][a-z0-9_]*(\.[a-z0-9_]+)*$/, 'key: lowercase, dot-separated');

// ---------- conditions ----------

export type Condition =
  | { field: string; equals: string | number | boolean }
  | { field: string; in: Array<string | number> }
  | { field: string; includes: string }
  | { field: string; gte: number }
  | { field: string; lt: number }
  | { profile: string }
  | { all: Condition[] }
  | { any: Condition[] }
  | { not: Condition };

export const conditionSchema: z.ZodType<Condition> = z.lazy(() =>
  z.union([
    z.strictObject({ field: key, equals: z.union([z.string(), z.number(), z.boolean()]) }),
    z.strictObject({ field: key, in: z.array(z.union([z.string(), z.number()])).min(1) }),
    z.strictObject({ field: key, includes: z.string() }),
    z.strictObject({ field: key, gte: z.number() }),
    z.strictObject({ field: key, lt: z.number() }),
    z.strictObject({ profile: key }),
    z.strictObject({ all: z.array(conditionSchema).min(1) }),
    z.strictObject({ any: z.array(conditionSchema).min(1) }),
    z.strictObject({ not: conditionSchema }),
  ]),
);

// ---------- fields ----------

const option = z.strictObject({
  value: key,
  label: z.string().min(1),
  /** Multi-choice only: cannot be picked together with another option (e.g. "none"). */
  exclusive: z.boolean().optional(),
});

const fieldBase = {
  key,
  label: z.string().min(1),
  /** Plain-language explanation next to medical terms (§6.1.9). */
  help: z.string().optional(),
  requirement: z.enum(FIELD_REQUIREMENTS),
  /** Also required_for_plan while this holds: requirement depends on the profile (§6.5). */
  requiredWhen: conditionSchema.optional(),
  /** Rule ids that read this field. Empty → release warning (§6.1.1). */
  usedByRules: z.array(z.string()).default([]),
  /** Offer "Bilmirəm" (§6.1.8). */
  allowUnknown: z.boolean().default(false),
  /** Extra visibility condition inside its module. */
  when: conditionSchema.optional(),
  /** Open clinical question for the nephrologist, e.g. "TODO(K2): options". */
  todo: z.string().optional(),
};

export const fieldSchema = z.discriminatedUnion('kind', [
  z.strictObject({ ...fieldBase, kind: z.literal('single_choice'), options: z.array(option).min(2) }),
  z.strictObject({ ...fieldBase, kind: z.literal('multi_choice'), options: z.array(option).min(2) }),
  z.strictObject({ ...fieldBase, kind: z.literal('yes_no') }),
  z.strictObject({
    ...fieldBase,
    kind: z.literal('number'),
    unit: z.string().optional(),
    min: z.number().optional(),
    max: z.number().optional(),
    integer: z.boolean().default(false),
  }),
  z.strictObject({ ...fieldBase, kind: z.literal('text'), maxLength: z.number().int().positive().default(500) }),
  z.strictObject({ ...fieldBase, kind: z.literal('date') }),
  /**
   * An exact value goes to the labs module (asked only while no fresh result exists).
   * `approximateOptions`: what the patient can pick when they don't have the lab sheet,
   * stored here as an answer and always shown as approximate (never as a lab result).
   */
  z.strictObject({
    ...fieldBase,
    kind: z.literal('lab'),
    labType: z.enum(LAB_TYPES),
    approximateOptions: z.array(option).min(1).optional(),
  }),
  /** Known from the patient record; never shown. */
  z.strictObject({ ...fieldBase, kind: z.literal('system'), source: z.enum(SYSTEM_SOURCES) }),
]);
export type Field = z.infer<typeof fieldSchema>;
export type FieldKind = Field['kind'];

// ---------- structure ----------

export const MAX_FIELDS_PER_PAGE = 6; // §6.1.8: 4–6 questions per screen

const page = z.strictObject({ title: z.string().optional(), fields: z.array(key).min(1) });

const moduleSchema = z.strictObject({
  key,
  title: z.string().min(1),
  /** Omitted → always shown. */
  when: conditionSchema.optional(),
  pages: z.array(page).min(1),
});
export type QuestionnaireModule = z.infer<typeof moduleSchema>;

const profile = z.strictObject({ key, title: z.string().min(1), when: conditionSchema });

/** A state where no plan is generated and the patient is sent to the doctor (CLAUDE.md §2, §7). */
const stop = z.strictObject({
  key,
  /** Safety state it raises: out_of_scope, conflicting_data, requires_clinician_review, blocked. */
  status: z.enum(STOP_STATES),
  when: conditionSchema,
  message: z.string().min(1),
  todo: z.string().optional(),
});

export const QUESTIONNAIRE_STATUSES = ['draft', 'approved'] as const;

export const questionnaireSchemaDoc = z
  .strictObject({
    key,
    version: z.number().int().positive(),
    title: z.string().min(1),
    /** draft never runs in production (§2.1). */
    status: z.enum(QUESTIONNAIRE_STATUSES),
    /** Guideline / document the content comes from. */
    source: z.string().min(1),
    approvedBy: z.string().optional(),
    approvedAt: z.iso.date().optional(),
    profiles: z.array(profile).default([]),
    stops: z.array(stop).default([]),
    fields: z.array(fieldSchema).min(1),
    modules: z.array(moduleSchema).min(1),
  })
  .refine((d) => d.status === 'draft' || (d.approvedBy && d.approvedAt), {
    message: 'approved schema needs approvedBy and approvedAt',
    path: ['status'],
  });
export type QuestionnaireSchema = z.infer<typeof questionnaireSchemaDoc>;

// ---------- answers ----------

export type AnswerValue = string | number | boolean | string[];
/** `unknown: true` is the "Bilmirəm" answer. */
export type Answer = { value: AnswerValue } | { unknown: true };
export type Answers = Record<string, Answer>;

export const answerSchema: z.ZodType<Answer> = z.union([
  z.strictObject({ value: z.union([z.string(), z.number(), z.boolean(), z.array(z.string())]) }),
  z.strictObject({ unknown: z.literal(true) }),
]);
export const answersSchema = z.record(key, answerSchema);

/** Body of a save: answers for the version the client was given (409 if it changed since). */
export const saveAnswersSchema = z.object({
  versionId: z.uuid(msg('version_invalid')),
  answers: answersSchema.refine((a) => Object.keys(a).length > 0, msg('no_answers')),
});
export type SaveAnswersInput = z.infer<typeof saveAnswersSchema>;
