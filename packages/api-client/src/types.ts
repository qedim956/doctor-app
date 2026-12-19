import type { Capability, ConsentKind, Locale, MealPhoto, ShoppingLine } from "@clinic/domain";
import type {
  Answers,
  AssessmentDue,
  AssessmentKind,
  DiaryAssessment,
  LabRemindersResult,
  PewSignals,
  SgaRating,
  DiaryProgress,
  FoodLogSource,
  DayTotals,
  MealPlanOutcome,
  MealType,
  PlanFinding,
  PlanValues,
  NutrientTarget,
  StoneGuidance,
  StoneUrineParameter,
  StoneFinding,
  FindingSuggestion,
  WeightBasis,
  FoodCategory,
  FoodNutrient,
  FoodVerificationStatus,
  RecipeNutrition,
  FluidResolution,
  FluidTargetKind,
  IdwgEntry,
  RuleSource,
  GlucoseUnit,
  GlucoseContext,
  PhosphorusSource,
  WarningLevel,
  CareTeamStatus,
  DoctorApprovalStatus,
  LinkRequestStatus,
  KnownValues,
  LabFreshness,
  LabSource,
  LabType,
  LabVerificationStatus,
  Progress,
  QuestionnaireSchema,
  VisiblePage,
} from "@clinic/domain";

export type Patient = {
  id: string;
  fullName: string;
  birthDate: string;
  sex: 'male' | 'female';
  age: number;
};

export type LabResult = {
  id: string;
  patientId: string;
  type: LabType;
  value: number;
  unit: string;
  canonicalValue: number;
  canonicalUnit: string;
  takenAt: string;
  /** Reference range from the report, in `unit`. null = not supplied. */
  referenceLow: number | null;
  referenceHigh: number | null;
  /** Set by the server from who entered it. */
  source: LabSource;
  enteredBy: string | null;
  verificationStatus: LabVerificationStatus;
  verifiedBy: string | null;
  verifiedAt: string | null;
  createdAt: string;
  /** Per lab type (CLAUDE.md §6, gate K3). `unknown` until the window is approved; only `fresh` is current. */
  freshness: LabFreshness;
};

export type Egfr = {
  value: number;
  formula: string;
  basedOnLabId: string;
  takenAt: string; // JSON-da tarix string gəlir
  /** Freshness of the creatinine it is based on. */
  inputFreshness: LabFreshness;
  /** KDIGO GFR category (g1…g5), from the approved content. */
  stage?: 'g1' | 'g2' | 'g3a' | 'g3b' | 'g4' | 'g5' | null;
};

export type AuthUser = {
  id: string;
  email: string;
  role: 'doctor' | 'patient';
  patientId: string | null;
  mustChangePassword: boolean;
  createdAt: string;
  passwordChangedAt: string;
  language: Locale;
};

/** `GET /auth/me`: the user plus capabilities, to show admin/review areas (the API checks each call). */
export type Me = AuthUser & { capabilities: Capability[] };

/** Admin list of active capability grants (CLAUDE.md §14). */
export type CapabilityGrantView = { userId: string; email: string | null; capability: Capability; grantedAt: string };

export type AuthTokens = { accessToken: string; refreshToken: string };

export type Session = AuthTokens & { user: AuthUser };

export type PatientAccount = { user: AuthUser; temporaryPassword: string };

export type FluidIntake = {
  id: string;
  patientId: string;
  amountMl: number;
  source: 'drink' | 'food';
  consumedAt: string; // ISO, UTC
  createdAt: string;
};

export type FluidsToday = {
  date: string; // 'YYYY-MM-DD', local day in Asia/Baku
  /** Drinks only (the entries). */
  totalMl: number;
  /** K14: water of logged foods (mL); unknownEntries = diary entries whose water is unknown (not counted). */
  foodWater?: { ml: number; unknownEntries: number } | null;
  /** Drinks + food water: what counts against a fluid target. */
  allMl?: number;
  entries: FluidIntake[]; // newest first
};

/** Drinks + food water (K14), falling back to drinks for an older API. */
export const fluidAllMl = (d: { totalMl: number; allMl?: number }) => d.allMl ?? d.totalMl;

export type LabsSummary = {
  latest: LabResult[];
  /** eGFR (CKD-EPI 2021); gate K4 approved 2026-12-20, so patients get it too. */
  egfr: Egfr | null;
  /** Patients only: why eGFR is not included. */
  egfrHiddenReason?: 'pending_clinical_approval';
  /** Doctors only: false while the formula awaits the nephrologist's approval (K4). */
  egfrApproved?: boolean;
};
/** GET/POST /patients/:id/questionnaires/:key */
export type QuestionnaireState = {
  version: {
    id: string;
    key: string;
    version: number;
    title: string;
    /** `draft`: content not clinically approved yet; the app must say so. */
    status: "draft" | "approved";
    source: string;
  };
  definition: QuestionnaireSchema;
  /** Current answer per field. */
  answers: Answers;
  /** Not asked: from the patient record (sex, age) and fresh labs. */
  known: KnownValues;
  pages: VisiblePage[];
  progress: Progress;
};

export type Workplace = { clinicName: string; receptionHours: string | null };

/** A doctor as patients see them: no email or account data. */
export type DoctorSummary = {
  id: string;
  fullName: string;
  degree: string;
  specialty: string;
  workplaces: Workplace[];
};

export type DoctorProfile = {
  userId: string;
  fullName: string;
  degree: string;
  specialty: string;
  workplaces: Workplace[];
  /** `pending` until an administrator approves (CLAUDE.md §14). */
  approvalStatus: DoctorApprovalStatus;
  approvedAt: string | null;
  updatedAt: string;
};

export type CareTeamEntry = { doctor: DoctorSummary; status: CareTeamStatus; requestId: string | null };

export type LinkRequest = {
  id: string;
  patientId: string;
  doctorUserId: string;
  requestedBy: string;
  status: LinkRequestStatus;
  createdAt: string;
  decidedAt: string | null;
  decidedBy: string | null;
};

/** A pending request as the doctor sees it. */
export type IncomingLinkRequest = {
  id: string;
  createdAt: string;
  patient: { id: string; fullName: string; age: number; sex: "male" | "female" };
};

/** A doctor's note about a patient (doctors only). */
/** GET/POST /patients/:id/consents — texts in the request language and the patient's decisions. */
export type ConsentsStatus = {
  /** draft: the texts await legal review. */
  status: "draft" | "approved";
  version: number;
  documents: Array<{ kind: ConsentKind; version: number; required: boolean; title: string; body: string; granted: boolean; decidedAt: string | null }>;
  missingRequired: boolean;
};

/** GET/POST /patients/:id/assistant/messages — the patient's AI assistant conversation. */
export type AssistantMessage = { id: string; role: "patient" | "assistant"; text: string; createdAt: string };
export type AssistantPage = {
  items: AssistantMessage[];
  nextCursor: string | null;
  /** False while the assistant awaits clinical approval (questions are refused). */
  available: boolean;
  promptVersion: string;
};
export type AssistantExchange = { question: AssistantMessage; answer: AssistantMessage };

export type ClinicalNote = {
  id: string;
  patientId: string;
  text: string;
  createdAt: string;
  /** fullName is null if the author has no profile. */
  author: { id: string; fullName: string | null };
};

/** GET /patients/:id/nutrition/fluid-target */
export type FluidTarget = {
  /** FluidConflictResolver result (dates arrive as ISO strings). */
  resolution: FluidResolution;
  /** The daily intake number tracked in the app; null when there is none. */
  intakeTarget: { kind: FluidTargetKind; ml: number } | null;
  /** Hourly "drink" reminders only when true. */
  remindToDrink: boolean;
  inputs: {
    questionnaireVersion: number | null;
    profiles: string[];
    residualUrine: { volumeMl: number; measuredOn: string; fresh: boolean } | null;
  };
  ruleset: { key: string; version: number; status: "draft" | "approved" };
  engineVersion: number;
  calculatedAt: string;
};

export type DialysisRecordBase = { id: string; patientId: string; enteredBy: string; createdAt: string };

export type DialysisSummary = {
  currentDryWeightKg: number | null;
  dryWeights: Array<DialysisRecordBase & { weightKg: number; effectiveFrom: string }>;
  sessions: Array<DialysisRecordBase & { sessionDate: string; preWeightKg: number; postWeightKg: number | null; durationMinutes: number | null }>;
  latestUrineOutput: (DialysisRecordBase & { volumeMl: number; periodHours: number; measuredOn: string }) | null;
  urineOutputs: Array<DialysisRecordBase & { volumeMl: number; periodHours: number; measuredOn: string }>;
  idwg: IdwgEntry[];
};

/** GET /patients/:id/nutrition/idwg — soft alerts for the dialysis team's assessment. */
export type IdwgMonitor = {
  alertPercent: number;
  source: RuleSource;
  ufRate: { alertAboveMlPerHourPerKg: number; source: RuleSource };
  /** alert null: "sustained" is not defined in the reference yet (not evaluated). */
  aboveTargetWeight: { alertAboveKg: number; alert: boolean | null; source: RuleSource };
  ruleset: { key: string; version: number; status: "draft" | "approved" };
  currentDryWeightKg: number | null;
  /** Gain per day between sessions: early warning (owner 2026-12-20); null when the rule does not run. */
  perDay?: { alertAtKg: number; source: RuleSource } | null;
  /** IDWG % of dry weight: stronger warning (owner 2026-12-20). */
  severe?: { alertPercent: number; source: RuleSource } | null;
  entries: Array<
    IdwgEntry & { alert: boolean; severeAlert?: boolean; perDayKg?: number | null; perDayAlert?: boolean; ufRateMlPerHourPerKg: number | null; ufRateAlert: boolean }
  >;
};

type Names = { az: string; ru: string; en: string };

/** GET /foods, /foods/:id. Only reported nutrients are present (absent = unknown). */
export type Food = {
  id: string;
  key: string;
  source: string;
  sourceVersion: string;
  sourceFoodId: number;
  sourceDescription: string;
  category: FoodCategory;
  state: "raw" | "cooked" | "dry" | "prepared";
  verificationStatus: FoodVerificationStatus;
  names: Names;
  per100g: Partial<Record<FoodNutrient, number>>;
};

/** GET /recipes, /recipes/:id. Nutrition is recomputed from the food database. */
export type RecipeView = {
  id: string;
  key: string;
  version: number;
  status: "draft" | "approved";
  category: string;
  servings: number;
  waterMl: number | null;
  preparation: string;
  note: string | null;
  names: Names;
  ingredients: Array<{
    position: number;
    foodId: string;
    grams: number;
    foodKey: string | null;
    names: Names | null;
    verificationStatus: FoodVerificationStatus | null;
  }>;
  nutrition: RecipeNutrition;
  disclosure: { saltIncluded: boolean; cookingLossApplied: boolean };
};

/** GET /patients/:id/nutrition/targets */
export type NutrientTargets = {
  status: string;
  weight: WeightBasis | null;
  targets: NutrientTarget[];
  /** Kidney stones: guidance texts for the stone type (doctor-only reminders only in the doctor's view). */
  stoneGuidance: StoneGuidance[];
  /** Guidance by profile (e.g. transplant food safety); doctor-only texts only in the doctor's view. */
  guidance: StoneGuidance[];
  /** Kidney transplant: phase set by the doctor; `reconfirmDue` after the early period. null without a transplant. */
  transplant: { phase: "early" | "stable" | "dysfunction" | "unknown" | null; note: string | null; setAt: string | null; reconfirmDue: boolean } | null;
  /** Doctor's individual targets per kg of the weight basis. */
  individualTargets: Partial<Record<"protein" | "energy", { min: number; max: number; note: string | null; ruleId?: string | null; ketoAnalogues?: boolean | null; at: string }>>;
  ruleset: { key: string; version: number; status: "draft" | "approved"; approvedBy: string | null };
  engineVersion: number;
  calculatedAt: string;
};

/** Meal plans (CLAUDE.md §10–13). */
export type MealPlanStatus = "generating" | "generation_failed" | "awaiting_review" | "approved" | "rejected";
export type MealPlanSummary = {
  id: string;
  status: MealPlanStatus;
  outcome: MealPlanOutcome | null;
  errorCode: string | null;
  createdAt: string;
  finishedAt: string | null;
  review: { decision: "approved" | "rejected"; note: string | null; reviewedAt: string } | null;
  /** Built from an earlier clinical reference: hidden from the patient, cannot be approved. */
  referenceOutdated: boolean;
};
export type MealPlanItem = {
  ref: string;
  names: { az: string; ru: string; en: string };
  amount: number;
  unit: "serving" | "g";
  values: PlanValues;
  /** Raw foods to buy for this item; absent on older plans. */
  buy?: ShoppingLine[];
};
/** dish / photo / steps: absent on plans made before schema 2. */
export type MealPlanDay = {
  day: number;
  meals: Array<{ mealType: MealType; note: string; dishId?: string; fluidMl?: number; dish?: string; photo?: MealPhoto; steps?: string[]; items: MealPlanItem[] }>;
};
export type MealPlanDetail = MealPlanSummary & { days: MealPlanDay[] | null; totals: DayTotals[] | null; targets: NutrientTarget[] };
/** GET /patients/:id/meal-plans/:planId/swap-options */
export type MealSwapOptions = { day: number; mealIndex: number; mealType: MealType; currentDishId: string | null; options: Array<{ dishId: string; name: string; portion: number }> };
export type MealPlanSwapView = { day: number; mealIndex: number; fromDishId: string | null; toDishId: string; portion: number; outcome: string; swappedBy: string; swappedAt: string };

export type MealPlanDoctorDetail = MealPlanDetail & {
  /** Patient swaps, oldest first (the plan above already includes them). */
  swaps?: MealPlanSwapView[];
  findings: PlanFinding[] | null;
  versions: { model: string | null; prompt: string; schema: number; validationRuleset: number; targetsRuleset: number; targetsEngine: number };
  attempts: number;
};

/** Food diary (CLAUDE.md §12). */
export type FoodLogEntry = {
  id: string;
  eatenAt: string;
  mealType: MealType;
  ref: string;
  names: { az: string; ru: string; en: string };
  amount: number;
  unit: "serving" | "g";
  values: PlanValues;
  source: FoodLogSource;
  planId: string | null;
};
export type FoodLogDay = { date: string; entries: FoodLogEntry[]; totals: PlanValues; targetsStatus: string; progress: DiaryProgress[] };
export type FoodLogRecent = Pick<FoodLogEntry, "ref" | "names" | "amount" | "unit" | "mealType">;
export type FoodCatalogHit = {
  ref: string;
  kind: "recipe" | "food";
  names: { az: string; ru: string; en: string };
  category: string;
  per: "serving" | "100g";
  values: PlanValues;
  /** Foods only; null when unknown or while the mapping awaits approval. */
  phosphorusSource: { source: PhosphorusSource; warning: WarningLevel; rule: RuleSource } | null;
};

/** POST/GET /patients/:id/monitoring/assessments — clinician records (insert only). */
export type AssessmentView = {
  id: string;
  patientId: string;
  kind: AssessmentKind;
  assessedOn: string;
  sgaRating: SgaRating | null;
  stable: boolean | null;
  note: string | null;
  recordedBy: string;
  createdAt: string;
};

/** GET /patients/:id/monitoring */
export type MonitoringOverview = {
  today: string;
  diary: DiaryAssessment;
  reminders: AssessmentDue[];
  pew: PewSignals;
  /** Kidney transplant: lab-due reminders and signals (both viewers). */
  transplant: LabRemindersResult;
  /** Doctor only. */
  lastSga?: { rating: SgaRating | null; assessedOn: string; note: string | null } | null;
  ruleset: { key: string; version: number; status: "draft" | "approved" };
};

/** GET /patients/:id/weights: one weight per day (newest record of the day), oldest first. */
export type WeightRecordView = { id: string; measuredOn: string; weightKg: number; enteredBy: string; createdAt: string };
export type WeightHistory = { latest: WeightRecordView | null; records: WeightRecordView[] };

/** GET /patients/:id/stones. Panel values in mmol/day (volume ml/day); null = not measured. */
export type StonePanelView = { id: string; collectedOn: string; enteredBy: string; createdAt: string } & Record<StoneUrineParameter, number | null>;
export type StoneFindingView = { id: string; finding: StoneFinding; present: boolean; setBy: string; createdAt: string };
export type StonesState = {
  panels: StonePanelView[];
  latest: StonePanelView | null;
  suggestions: FindingSuggestion[];
  findings: StoneFindingView[];
  confirmed: StoneFinding[];
};

/** GET /patients/:id/blood-pressure, newest first. mmHg. */
export type BloodPressureView = { id: string; measuredAt: string; systolic: number; diastolic: number; pulse: number | null; enteredBy: string; createdAt: string };
/** GET /patients/:id/glucose, newest first; value in the unit it was entered in. */
/** Home urine pH (kidney stones). */
export type UrinePhView = { id: string; measuredAt: string; value: number; enteredBy: string; createdAt: string };
export type GlucoseView = { id: string; measuredAt: string; value: number; unit: GlucoseUnit; context: GlucoseContext; enteredBy: string; createdAt: string };

export type { Page } from "@clinic/domain";
