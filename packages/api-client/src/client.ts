import type {
  ChangePasswordInput,
  AskAssistantInput,
  ConsentDecisionInput,
  MealSwapInput,
  RegisterPushTokenInput,
  CreateClinicalNoteInput,
  CreateDialysisSessionInput,
  CreateDryWeightInput,
  CreateWeightInput,
  CreateStoneUrinePanelInput,
  SetStoneFindingInput,
  CreateBloodPressureInput,
  CreateGlucoseInput,
  CreateUrinePhInput,
  CreateLinkRequestInput,
  CreateUrineOutputInput,
  FluidPrescriptionInput,
  NutrientPrescriptionInput,
  IndividualTargetInput,
  TransplantPhaseInput,
  MealPlanReviewInput,
  CreateFoodLogInput,
  DoctorProfileInput,
  RegisterDoctorInput,
  RegisterPatientInput,
  CreateFluidIntakeInput,
  CreateLabInput,
  CreatePatientAccountInput,
  CreatePatientInput,
  LabType,
  LoginInput,
  ResetPasswordInput,
  SaveAnswersInput,
  CreateAssessmentInput,
} from "@clinic/domain";
import { API_PREFIX, type Capability, type Locale, type Page } from "@clinic/domain";
import { ApiError, NetworkError, type FieldError } from "./errors.js";
import type {
  MealSwapOptions,
  ConsentsStatus,
  AssistantExchange,
  AssistantPage,
  AssessmentView,
  AuthTokens,
  AuthUser,
  CapabilityGrantView,
  Me,
  CareTeamEntry,
  ClinicalNote,
  MonitoringOverview,
  DoctorProfile,
  DialysisSummary,
  WeightHistory,
  StonesState,
  BloodPressureView,
  GlucoseView,
  UrinePhView,
  DoctorSummary,
  Food,
  FluidTarget,
  IdwgMonitor,
  FoodCatalogHit,
  FoodLogDay,
  FoodLogEntry,
  FoodLogRecent,
  MealPlanDetail,
  MealPlanDoctorDetail,
  MealPlanSummary,
  NutrientTargets,
  IncomingLinkRequest,
  LinkRequest,
  FluidIntake,
  FluidsToday,
  LabResult,
  LabsSummary,
  Patient,
  PatientAccount,
  QuestionnaireState,
  RecipeView,
  Session,
} from "./types.js";

/** Where the app keeps tokens: SecureStore on mobile, httpOnly cookies in the panel. */
export interface TokenStore {
  get(): Promise<AuthTokens | null>;
  set(tokens: AuthTokens): Promise<void>;
  clear(): Promise<void>;
}

export type ApiClientOptions = {
  tokens?: TokenStore;
  /** Called once the refresh token is rejected: the app should show the login screen. */
  onSessionExpired?: () => void;
  /** Give up after this long and throw NetworkError (default 15 s), instead of hanging. */
  timeoutMs?: number;
  /**
   * Default true. Set false where rotated tokens can't be stored (e.g. a Next.js Server
   * Component render): refreshing there would burn the refresh token. A 401 is then
   * thrown as is and the caller decides (usually: redirect to login).
   */
  autoRefresh?: boolean;
  /** UI language sent as Accept-Language; the API answers error texts in it (CLAUDE.md §17). */
  locale?: () => string | undefined | Promise<string | undefined>;
};

type RequestOptions = RequestInit & {
  /** false for login/refresh/reset: a 401 there is a real answer, not an expired token. */
  auth?: boolean;
};

type ErrorBody = { message?: unknown; errors?: unknown; code?: unknown };

function toApiError(status: number, body: ErrorBody | null): ApiError {
  const message = typeof body?.message === "string" ? body.message : "Unknown error";
  const fieldErrors: FieldError[] = Array.isArray(body?.errors)
    ? body.errors.filter(
        (e: unknown): e is FieldError =>
          typeof e === "object" && e !== null && "field" in e && "message" in e &&
          typeof e.field === "string" && typeof e.message === "string",
      )
    : [];
  const code = typeof body?.code === "string" ? body.code : undefined;
  return new ApiError(status, message, fieldErrors, code);
}

/** Page request for list endpoints: `cursor` is the previous page's `nextCursor`. */
export type PageParams = { limit?: number; cursor?: string };

function pageQuery(page: PageParams, extra: Record<string, string> = {}) {
  const q = new URLSearchParams(extra);
  if (page.limit !== undefined) q.set("limit", String(page.limit));
  if (page.cursor) q.set("cursor", page.cursor);
  const s = q.toString();
  return s ? `?${s}` : "";
}

export function createApiClient(baseUrl: string, options: ApiClientOptions = {}) {
  const { tokens, onSessionExpired, autoRefresh = true, timeoutMs = 15_000 } = options;

  /**
   * Single-flight refresh: parallel 401s share one refresh call. Two refreshes with the
   * same token would look like token theft to the server and revoke the whole session.
   */
  let refreshing: Promise<boolean> | null = null;

  async function send(path: string, init: RequestOptions, accessToken?: string): Promise<Response> {
    const { auth: _auth, ...rest } = init;
    // A server that never answers (wrong IP, no Wi-Fi) must not leave the app spinning.
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), timeoutMs);
    rest.signal?.addEventListener('abort', () => controller.abort());
    const locale = await options.locale?.();
    try {
      return await fetch(`${baseUrl}${API_PREFIX}${path}`, {
        ...rest,
        signal: controller.signal,
        headers: {
          "Content-Type": "application/json",
          ...(locale ? { "Accept-Language": locale } : {}),
          ...(accessToken ? { Authorization: `Bearer ${accessToken}` } : {}),
          ...rest.headers,
        },
      });
    } catch {
      throw new NetworkError("Serverə qoşulmaq olmadı");
    } finally {
      clearTimeout(timer);
    }
  }

  async function refreshTokens(): Promise<boolean> {
    refreshing ??= (async () => {
      try {
        const current = await tokens?.get();
        if (!current) return false;
        const res = await send("/auth/refresh", {
          method: "POST",
          body: JSON.stringify({ refreshToken: current.refreshToken }),
        });
        if (!res.ok) return false;
        const session = (await res.json()) as Session;
        await tokens?.set({ accessToken: session.accessToken, refreshToken: session.refreshToken });
        return true;
      } catch (e) {
        if (e instanceof NetworkError) throw e; // offline is not "logged out"
        return false;
      } finally {
        refreshing = null;
      }
    })();
    return refreshing;
  }

  async function request<T>(path: string, init: RequestOptions = {}): Promise<T> {
    const store = init.auth === false ? undefined : tokens;
    let res = await send(path, init, (await store?.get())?.accessToken);

    if (res.status === 401 && store && autoRefresh) {
      if (await refreshTokens()) {
        res = await send(path, init, (await store.get())?.accessToken);
      } else {
        await store.clear();
        onSessionExpired?.();
      }
    }

    if (!res.ok) {
      const body = (await res.json().catch(() => null)) as ErrorBody | null;
      throw toApiError(res.status, body);
    }
    if (res.status === 204) {
      return undefined as unknown as T;
    }
    return (await res.json()) as T;
  }

  async function startSession(promise: Promise<Session>): Promise<Session> {
    const session = await promise;
    await tokens?.set({ accessToken: session.accessToken, refreshToken: session.refreshToken });
    return session;
  }

  const post = (body: unknown, extra: RequestOptions = {}): RequestOptions => ({
    method: "POST",
    body: JSON.stringify(body),
    ...extra,
  });

  return {
    auth: {
      login: (input: LoginInput) =>
        startSession(request<Session>("/auth/login", post(input, { auth: false }))),
      me: () => request<Me>("/auth/me"),
      setLanguage: (language: Locale) =>
        request<AuthUser>("/auth/me/language", { method: "PATCH", headers: { "content-type": "application/json" }, body: JSON.stringify({ language }) }),
      /** Self-registration; returns a session like login. */
      registerPatient: (input: RegisterPatientInput) =>
        startSession(request<Session>("/auth/register/patient", post(input, { auth: false }))),
      /** The doctor's profile starts as pending approval. */
      registerDoctor: (input: RegisterDoctorInput) =>
        startSession(request<Session>("/auth/register/doctor", post(input, { auth: false }))),
      /** Also replaces the temporary password; returns a fresh session. */
      changePassword: (input: ChangePasswordInput) =>
        startSession(request<Session>("/auth/change-password", post(input))),
      forgotPassword: (email: string) =>
        request<void>("/auth/forgot-password", post({ email }, { auth: false })),
      resetPassword: (input: ResetPasswordInput) =>
        startSession(request<Session>("/auth/reset-password", post(input, { auth: false }))),
      /** Revokes the session on the server (best effort) and always clears local tokens. */
      logout: async () => {
        const current = await tokens?.get();
        try {
          if (current) {
            await request<void>("/auth/logout", post({ refreshToken: current.refreshToken }, { auth: false }));
          }
        } finally {
          await tokens?.clear();
        }
      },
    },
    patients: {
      list: (init?: RequestInit) => request<Patient[]>("/patients", init),
      get: (id: string) => request<Patient>(`/patients/${id}`),
      create: (input: CreatePatientInput) => request<Patient>("/patients", post(input)),
      remove: (id: string) => request<void>(`/patients/${id}`, { method: "DELETE" }),
      /** Doctor only. The temporary password is returned once. */
      openAccount: (patientId: string, input: CreatePatientAccountInput) =>
        request<PatientAccount>(`/patients/${patientId}/account`, post(input)),
    },
    labs: {
      /** Newest taken first, one page (`page.cursor` from the previous page's `nextCursor`). */
      list: (patientId: string, type?: LabType, page: PageParams = {}) =>
        request<Page<LabResult>>(`/patients/${patientId}/labs${pageQuery(page, type ? { type } : {})}`),
      create: (patientId: string, input: CreateLabInput) =>
        request<LabResult>(`/patients/${patientId}/labs`, post(input)),
      summary: (patientId: string, init?: RequestInit) =>
        request<LabsSummary>(`/patients/${patientId}/labs/summary`, init),
      /** Doctor only. Idempotent. */
      verify: (patientId: string, labId: string) =>
        request<LabResult>(`/patients/${patientId}/labs/${labId}/verify`, { method: "POST" }),
    },
    fluids: {
      /** Omit `consumedAt` for "I just drank": the server uses its own clock. */
      add: (patientId: string, input: CreateFluidIntakeInput) =>
        request<FluidIntake>(`/patients/${patientId}/fluids`, post(input)),
      /** Last 7 local days, oldest first. */
      week: (patientId: string, init?: RequestInit) =>
        request<Array<{ date: string; totalMl: number; foodWaterMl?: number | null; allMl?: number }>>(`/patients/${patientId}/fluids/week`, init),
      today: (patientId: string, init?: RequestInit) =>
        request<FluidsToday>(`/patients/${patientId}/fluids/today`, init),
      /** Undo an entry: it stays in the history but stops counting. Idempotent. */
      void: (patientId: string, intakeId: string) =>
        request<void>(`/patients/${patientId}/fluids/${intakeId}/void`, { method: 'POST' }),
    },
    doctors: {
      /** Doctors a patient can choose (name and specialty only). */
      list: (init?: RequestInit) => request<DoctorSummary[]>("/doctors", init),
      /** Doctor only. null until the doctor fills it in. */
      myProfile: (init?: RequestInit) => request<{ profile: DoctorProfile | null }>("/doctors/me/profile", init),
      setMyProfile: (input: DoctorProfileInput) =>
        request<DoctorProfile>("/doctors/me/profile", { method: "PUT", body: JSON.stringify(input) }),
    },
    careTeam: {
      /** Patient only: every doctor with this patient's status. */
      list: (patientId: string, init?: RequestInit) =>
        request<CareTeamEntry[]>(`/patients/${patientId}/care-team`, init),
      /** Sending it is the patient's consent to share data with the doctor. */
      request: (patientId: string, input: CreateLinkRequestInput) =>
        request<LinkRequest>(`/patients/${patientId}/care-team/requests`, post(input)),
      cancel: (patientId: string, requestId: string) =>
        request<LinkRequest>(`/patients/${patientId}/care-team/requests/${requestId}/cancel`, { method: "POST" }),
      removeDoctor: (patientId: string, doctorUserId: string) =>
        request<void>(`/patients/${patientId}/care-team/doctors/${doctorUserId}`, { method: "DELETE" }),
    },
    admin: {
      /** Admin capability: every doctor profile, pending first. */
      doctors: (init?: RequestInit) => request<DoctorProfile[]>("/admin/doctors", init),
      setDoctorApproval: (userId: string, status: "approved" | "rejected") =>
        request<void>(`/admin/doctors/${userId}/approval`, { method: "POST", body: JSON.stringify({ status }) }),
      capabilities: (init?: RequestInit) => request<CapabilityGrantView[]>("/admin/capabilities", init),
      grant: (email: string, capability: Capability) =>
        request<{ userId: string; email: string; capability: Capability }>("/admin/capabilities", {
          method: "POST",
          body: JSON.stringify({ email, capability }),
        }),
      revoke: (userId: string, capability: Capability) =>
        request<void>(`/admin/capabilities/${userId}/${capability}`, { method: "DELETE" }),
    },
    doctorRequests: {
      /** Doctor only: pending requests addressed to them. */
      list: (init?: RequestInit) => request<IncomingLinkRequest[]>("/doctor/requests", init),
      accept: (requestId: string) => request<LinkRequest>(`/doctor/requests/${requestId}/accept`, { method: "POST" }),
      decline: (requestId: string) => request<LinkRequest>(`/doctor/requests/${requestId}/decline`, { method: "POST" }),
    },
    nutrition: {
      /** Daily fluid target from the versioned rules, with its source. */
      fluidTarget: (patientId: string, init?: RequestInit) =>
        request<FluidTarget>(`/patients/${patientId}/nutrition/fluid-target`, init),
      /** Hemodialysis: IDWG with the monitoring alert. */
      idwg: (patientId: string, init?: RequestInit) => request<IdwgMonitor>(`/patients/${patientId}/nutrition/idwg`, init),
      /** Doctor only: individual daily fluid prescription (overrides every calculated value). */
      prescribe: (patientId: string, input: FluidPrescriptionInput) =>
        request<FluidTarget>(`/patients/${patientId}/nutrition/fluid-prescription`, post(input)),
      /** Daily nutrient targets with sources. */
      targets: (patientId: string, init?: RequestInit) =>
        request<NutrientTargets>(`/patients/${patientId}/nutrition/targets`, init),
      /** Doctor only: daily potassium / phosphorus limit. */
      prescribeNutrient: (patientId: string, input: NutrientPrescriptionInput) =>
        request<NutrientTargets>(`/patients/${patientId}/nutrition/nutrient-prescription`, post(input)),
      clearNutrient: (patientId: string, nutrient: "potassium" | "phosphorus") =>
        request<NutrientTargets>(`/patients/${patientId}/nutrition/nutrient-prescription/${nutrient}`, { method: "DELETE" }),
      /** Doctor only: individual protein / energy target per kg. */
      setIndividualTarget: (patientId: string, input: IndividualTargetInput) =>
        request<NutrientTargets>(`/patients/${patientId}/nutrition/individual-target`, post(input)),
      clearIndividualTarget: (patientId: string, nutrient: "protein" | "energy") =>
        request<NutrientTargets>(`/patients/${patientId}/nutrition/individual-target/${nutrient}`, { method: "DELETE" }),
      /** Doctor only: kidney transplant phase. */
      setTransplantPhase: (patientId: string, input: TransplantPhaseInput) =>
        request<NutrientTargets>(`/patients/${patientId}/nutrition/transplant-phase`, post(input)),
      clearPrescription: (patientId: string) =>
        request<FluidTarget>(`/patients/${patientId}/nutrition/fluid-prescription`, { method: "DELETE" }),
    },
    dialysis: {
      summary: (patientId: string, init?: RequestInit) => request<DialysisSummary>(`/patients/${patientId}/dialysis`, init),
      addDryWeight: (patientId: string, input: CreateDryWeightInput) =>
        request<unknown>(`/patients/${patientId}/dialysis/dry-weight`, post(input)),
      addSession: (patientId: string, input: CreateDialysisSessionInput) =>
        request<unknown>(`/patients/${patientId}/dialysis/sessions`, post(input)),
      addUrineOutput: (patientId: string, input: CreateUrineOutputInput) =>
        request<unknown>(`/patients/${patientId}/dialysis/urine-output`, post(input)),
    },
    vitals: {
      bloodPressure: (patientId: string, page: PageParams = {}, init?: RequestInit) =>
        request<Page<BloodPressureView>>(`/patients/${patientId}/blood-pressure${pageQuery(page)}`, init),
      addBloodPressure: (patientId: string, input: CreateBloodPressureInput) => request<unknown>(`/patients/${patientId}/blood-pressure`, post(input)),
      glucose: (patientId: string, page: PageParams = {}, init?: RequestInit) =>
        request<Page<GlucoseView>>(`/patients/${patientId}/glucose${pageQuery(page)}`, init),
      addGlucose: (patientId: string, input: CreateGlucoseInput) => request<unknown>(`/patients/${patientId}/glucose`, post(input)),
      urinePh: (patientId: string, page: PageParams = {}, init?: RequestInit) =>
        request<Page<UrinePhView>>(`/patients/${patientId}/urine-ph${pageQuery(page)}`, init),
      addUrinePh: (patientId: string, input: CreateUrinePhInput) => request<unknown>(`/patients/${patientId}/urine-ph`, post(input)),
    },
    weights: {
      history: (patientId: string, init?: RequestInit) => request<WeightHistory>(`/patients/${patientId}/weights`, init),
      /** A correction is a new record for the same day (insert only). */
      add: (patientId: string, input: CreateWeightInput) => request<unknown>(`/patients/${patientId}/weights`, post(input)),
    },
    stones: {
      /** Panels (newest first), suggestions from the latest panel, current findings. */
      state: (patientId: string, init?: RequestInit) => request<StonesState>(`/patients/${patientId}/stones`, init),
      /** Doctor only. A correction is a new panel (insert only). */
      addPanel: (patientId: string, input: CreateStoneUrinePanelInput) => request<StonesState>(`/patients/${patientId}/stones/urine-panels`, post(input)),
      /** Doctor only. Only confirmed findings run stone rules. */
      setFinding: (patientId: string, input: SetStoneFindingInput) => request<StonesState>(`/patients/${patientId}/stones/findings`, post(input)),
    },
    foods: {
      search: (query: { q?: string; category?: string; limit?: number } = {}, init?: RequestInit) => {
        const params = new URLSearchParams();
        if (query.q) params.set("q", query.q);
        if (query.category) params.set("category", query.category);
        if (query.limit) params.set("limit", String(query.limit));
        const qs = params.toString();
        return request<Food[]>(`/foods${qs ? `?${qs}` : ""}`, init);
      },
      get: (id: string, init?: RequestInit) => request<Food>(`/foods/${id}`, init),
    },
    foodLogs: {
      add: (patientId: string, input: CreateFoodLogInput) => request<FoodLogEntry>(`/patients/${patientId}/food-logs`, post(input)),
      /** Undo: the entry stops counting. */
      void: (patientId: string, entryId: string) => request<void>(`/patients/${patientId}/food-logs/${entryId}/void`, post({})),
      /** date = YYYY-MM-DD (local day); default today. */
      day: (patientId: string, date?: string, init?: RequestInit) =>
        request<FoodLogDay>(`/patients/${patientId}/food-logs/day${date ? `?date=${date}` : ""}`, init),
      recent: (patientId: string, init?: RequestInit) => request<FoodLogRecent[]>(`/patients/${patientId}/food-logs/recent`, init),
      search: (patientId: string, text: string, init?: RequestInit) =>
        request<FoodCatalogHit[]>(`/patients/${patientId}/food-logs/catalog?text=${encodeURIComponent(text)}`, init),
    },
    mealPlans: {
      /** Starts generation; poll `list` until the status changes. */
      generate: (patientId: string) => request<MealPlanSummary>(`/patients/${patientId}/meal-plans`, post({})),
      list: (patientId: string, init?: RequestInit) => request<MealPlanSummary[]>(`/patients/${patientId}/meal-plans`, init),
      /** Newest doctor-approved plan, or null. */
      current: (patientId: string, init?: RequestInit) => request<{ plan: MealPlanDetail | null }>(`/patients/${patientId}/meal-plans/current`, init),
      /** Doctor: full detail with findings and versions. */
      getForDoctor: (patientId: string, planId: string, init?: RequestInit) =>
        request<MealPlanDoctorDetail>(`/patients/${patientId}/meal-plans/${planId}`, init),
      review: (patientId: string, planId: string, input: MealPlanReviewInput) =>
        request<MealPlanDoctorDetail>(`/patients/${patientId}/meal-plans/${planId}/review`, post(input)),
      /** Patient: dishes that can replace one meal of the approved plan. */
      swapOptions: (patientId: string, planId: string, day: number, mealIndex: number, init?: RequestInit) =>
        request<MealSwapOptions>(`/patients/${patientId}/meal-plans/${planId}/swap-options?day=${day}&mealIndex=${mealIndex}`, init),
      /** Patient: swap one meal; returns the plan as the patient now has it. */
      swap: (patientId: string, planId: string, input: MealSwapInput) =>
        request<MealPlanDetail>(`/patients/${patientId}/meal-plans/${planId}/swaps`, post(input)),
    },
    recipes: {
      list: (init?: RequestInit) => request<RecipeView[]>("/recipes", init),
      get: (id: string, init?: RequestInit) => request<RecipeView>(`/recipes/${id}`, init),
    },
    monitoring: {
      /** 3-day food record, assessment reminders, dietitian signals; the doctor also gets the latest SGA. */
      overview: (patientId: string, init?: RequestInit) => request<MonitoringOverview>(`/patients/${patientId}/monitoring`, init),
      /** Doctor only. Newest first. */
      assessments: (patientId: string, init?: RequestInit) =>
        request<AssessmentView[]>(`/patients/${patientId}/monitoring/assessments`, init),
      /** Doctor only: SGA rating is entered, never calculated. */
      addAssessment: (patientId: string, input: CreateAssessmentInput) =>
        request<AssessmentView>(`/patients/${patientId}/monitoring/assessments`, post(input)),
    },
    notifications: {
      /** Registers this device for server push (generic texts only, CLAUDE.md §18). */
      registerPushToken: (input: RegisterPushTokenInput) => request<void>("/notifications/push-tokens", post(input)),
      unregisterPushToken: (token: string) => request<void>("/notifications/push-tokens/unregister", post({ token })),
    },
    consents: {
      /** The patient's own consents; texts in the UI language. */
      get: (patientId: string, init?: RequestInit) => request<ConsentsStatus>(`/patients/${patientId}/consents`, init),
      decide: (patientId: string, input: ConsentDecisionInput) => request<ConsentsStatus>(`/patients/${patientId}/consents`, post(input)),
    },
    assistant: {
      /** The patient's own conversation, newest first. */
      list: (patientId: string, page: PageParams = {}, init?: RequestInit) =>
        request<AssistantPage>(`/patients/${patientId}/assistant/messages${pageQuery(page)}`, init),
      /** One question; the answer comes back in the same response. */
      ask: (patientId: string, input: AskAssistantInput) =>
        request<AssistantExchange>(`/patients/${patientId}/assistant/messages`, post(input)),
    },
    notes: {
      /** Doctors linked to the patient only. Newest first. */
      list: (patientId: string, page: PageParams = {}, init?: RequestInit) =>
        request<Page<ClinicalNote>>(`/patients/${patientId}/notes${pageQuery(page)}`, init),
      add: (patientId: string, input: CreateClinicalNoteInput) =>
        request<ClinicalNote>(`/patients/${patientId}/notes`, post(input)),
    },
    questionnaires: {
      /** 404 when no version the server may serve exists (drafts only in development). */
      get: (patientId: string, key: string, init?: RequestInit) =>
        request<QuestionnaireState>(`/patients/${patientId}/questionnaires/${key}`, init),
      /** Draft save of some answers. 409 QUESTIONNAIRE_VERSION_CHANGED → reload. */
      save: (patientId: string, key: string, input: SaveAnswersInput) =>
        request<QuestionnaireState>(`/patients/${patientId}/questionnaires/${key}/answers`, post(input)),
    },
  };
}

export type ApiClient = ReturnType<typeof createApiClient>;
