import type {
  Answers,
  FluidTargetKind,
  FluidTargetStatus,
  RuleSource,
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
};

export type AuthUser = {
  id: string;
  email: string;
  role: 'doctor' | 'patient';
  patientId: string | null;
  mustChangePassword: boolean;
  createdAt: string;
  passwordChangedAt: string;
};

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
  totalMl: number;
  entries: FluidIntake[]; // newest first
};

export type LabsSummary = {
  latest: LabResult[];
  /** null for patients until clinical gate K4 is approved (see egfrHiddenReason). */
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
  status: FluidTargetStatus;
  /** Only when status is `ready`. */
  target: { kind: FluidTargetKind; ml: number; ruleId: string; source: RuleSource } | null;
  relevantProfiles: string[];
  inputs: { questionnaireVersion: number; profiles: string[] } | null;
  ruleset: { key: string; version: number; status: "draft" | "approved" };
  engineVersion: number;
  calculatedAt: string;
};
