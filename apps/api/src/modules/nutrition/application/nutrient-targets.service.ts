import { Inject, Injectable } from '@nestjs/common';
import {
  type Answer,
  CKD_STAGES,
  type CkdStage,
  computeNutrientTargets,
  type FoodChoice,
  foodChoices,
  labSignal,
  type NutrientPrescriptionInput,
  type NutritionGuidelines,
  type IndividualTargetInput,
  phosphorusSourceOf,
  profileGuidance,
  ruleAnswerFields,
  stoneGuidance,
  type TransplantPhaseInput, msg } from '@clinic/domain';
import { NUTRITION_GUIDELINES } from '../../../common/clinical-rules/guidelines.loader.js';
import { DomainError, NotFoundError } from '../../../common/errors.js';
import { DialysisService } from '../../dialysis/application/dialysis.service.js';
import { LabsService } from '../../labs/application/labs.service.js';
import { PatientsService } from '../../patients/application/patients.service.js';
import { QuestionnairesService } from '../../questionnaires/application/questionnaires.service.js';
import { StonesService } from '../../stones/application/stones.service.js';
import {
  newNutrientPrescription,
  NUTRIENT_PRESCRIPTION_REPOSITORY,
  type NutrientPrescriptionRepository,
} from '../infrastructure/nutrient-prescription.repositories.js';
import {
  CLINICAL_PLAN_REPOSITORY,
  type ClinicalPlanRepository,
  type IndividualTargetRow,
  newRow,
  type TransplantPhaseRow,
} from '../infrastructure/clinical-plan.repositories.js';
import { NUTRITION_CONFIG, type NutritionConfig } from './nutrition.service.js';

/** Bump when the calculation changes (CLAUDE.md §8). v2: nutrition-guidelines reference (2026-12-05). v3: several prescription-only protein ranges, HbA1c and stone type in food choice, protein at the range maximum when albumin is low (2026-12-13). v4: stone-type sodium and animal-protein rules, stone guidance (2026-12-14). v5: doctor-confirmed stone findings (2026-12-14). v6: transplant phase, doctor's individual protein/energy, HbA1c no longer relieves (2026-12-14). */
export const NUTRIENT_ENGINE_VERSION = 7;

const num = (a: Answer | undefined) => (a && 'value' in a && typeof a.value === 'number' ? a.value : null);
const str = (a: Answer | undefined) => (a && 'value' in a && typeof a.value === 'string' ? a.value : null);
const strs = (a: Answer | undefined) => (a && 'value' in a && Array.isArray(a.value) ? a.value.filter((x): x is string => typeof x === 'string') : []);
const isStage = (v: string | null): v is CkdStage => v !== null && (CKD_STAGES as readonly string[]).includes(v);

/** Daily nutrient targets per patient, from the approved ruleset and the patient's own data. */
@Injectable()
export class NutrientTargetsService {
  constructor(
    @Inject(NUTRITION_GUIDELINES) private readonly guidelines: NutritionGuidelines,
    @Inject(NUTRITION_CONFIG) private readonly config: NutritionConfig,
    @Inject(NUTRIENT_PRESCRIPTION_REPOSITORY) private readonly prescriptions: NutrientPrescriptionRepository,
    private readonly questionnaires: QuestionnairesService,
    private readonly dialysis: DialysisService,
    private readonly labs: LabsService,
    private readonly patients: PatientsService,
    private readonly stones: StonesService,
    @Inject(CLINICAL_PLAN_REPOSITORY) private readonly plan: ClinicalPlanRepository,
  ) {}

  async targets(patientId: string, now: Date, audience: 'patient' | 'doctor' = 'patient') {
    const state = await this.questionnaires.state(patientId, 'intake', now).catch((e: unknown) => {
      if (e instanceof NotFoundError) return null;
      throw e;
    });
    const [summary, latestLabs, prescriptions, stoneFindings, individual, phase] = await Promise.all([
      this.dialysis.summary(patientId, now),
      this.labs.latest(patientId, now),
      this.prescriptions.current(patientId),
      this.stones.confirmedFindings(patientId),
      this.plan.currentTargets(patientId),
      this.plan.currentPhase(patientId),
    ]);
    const answers = state?.answers ?? {};
    // Only fresh labs count as current (CLAUDE.md §6, §8).
    const fresh = (type: 'potassium' | 'phosphorus') => {
      const l = latestLabs.find((x) => x.type === type && x.freshness === 'fresh');
      return l ? { value: l.value, referenceHigh: l.referenceHigh } : null;
    };
    // HbA1c is context only: it never changes the food lists (owner 2026-12-14).
    const hba1c = latestLabs.find((x) => x.type === 'hba1c' && x.freshness === 'fresh');
    // Low albumin only against the laboratory's own lower limit, and only when fresh (no app number).
    const albumin = latestLabs.find((x) => x.type === 'albumin' && x.freshness === 'fresh');
    const albuminLow = !!albumin && albumin.referenceLow !== null && albumin.value < albumin.referenceLow;
    const stage = str(answers['ckd.stage']);
    // Only the answers the rules read (requireAnswers / excludeAnswers), never the whole questionnaire.
    const ruleAnswers: Record<string, unknown> = {};
    for (const f of ruleAnswerFields(this.guidelines)) {
      const a = answers[f];
      if (a && 'value' in a) ruleAnswers[f] = a.value; // "Bilmirəm" / approximate answers never meet a condition
    }
    // Glomerular disease: urine protein/creatinine ratio, fresh lab first, else the approximate range answer.
    const pcr = latestLabs.find((x) => x.type === 'pcr' && x.freshness === 'fresh');
    const pcrAnswer = str(answers['lab.pcr']);
    const inputs = {
      profiles: state?.progress.profiles ?? [],
      stops: state?.progress.stops ?? [],
      diagnosesAnswered: answers['dx.conditions'] !== undefined,
      ckdStage: isStage(stage) ? stage : null,
      stoneType: str(answers['stones.type']),
      stoneFindings,
      hba1cPercent: hba1c ? hba1c.value : null,
      albuminLow,
      heightCm: num(answers['core.height']),
      weightKg: num(answers['core.weight']),
      dryWeightKg: summary.currentDryWeightKg,
      labs: {
        potassium: labSignal(fresh('potassium'), str(answers['lab.potassium'])),
        phosphorus: labSignal(fresh('phosphorus'), str(answers['lab.phosphorus'])),
      },
      prescriptions,
      individualTargets: Object.fromEntries(Object.entries(individual).map(([k, v]) => [k, { min: v.min, max: v.max }])),
      transplantPhase: phase?.phase ?? null,
      answers: ruleAnswers,
      transplantDate: str(answers['tx.date']),
      proteinuria: {
        pcrMgPerG: pcr ? pcr.value : null,
        approximate: pcrAnswer === 'pcr_gte_3000' ? ('nephrotic' as const) : pcrAnswer === 'pcr_lt_3000' ? ('not_nephrotic' as const) : null,
      },
      allowUnapproved: this.config.allowDraft,
    };
    const g = this.guidelines;
    const result =
      g.status === 'draft' && !this.config.allowDraft
        ? { status: 'blocked' as const, weight: null, targets: [] as [] }
        : computeNutrientTargets(g, inputs);
    // Doctor-only reminders (e.g. drugs) are left out of the patient's own view.
    const guidance = stoneGuidance(g, { profiles: inputs.profiles, stoneType: inputs.stoneType, stoneFindings, allowUnapproved: this.config.allowDraft });
    const general = profileGuidance(g, { profiles: inputs.profiles, transplantPhase: inputs.transplantPhase, answers: ruleAnswers, allowUnapproved: this.config.allowDraft });
    const forAudience = <T extends { audience: string }>(xs: T[]) => (audience === 'doctor' ? xs : xs.filter((x) => x.audience === 'patient'));
    return {
      ...result,
      stoneGuidance: forAudience(guidance),
      guidance: forAudience(general),
      transplant: inputs.profiles.includes('transplant') ? this.transplantView(phase, answers['tx.date'], now) : null,
      individualTargets: individual,
      inputs: { ...inputs, questionnaireVersion: state?.version.version ?? null },
      ruleset: { key: g.key, version: g.version, status: g.status, approvedBy: g.approvedBy ?? null },
      engineVersion: NUTRIENT_ENGINE_VERSION,
      calculatedAt: now,
    };
  }

  /** Phosphorus source of a food category (null while the mapping awaits approval). */
  phosphorusSource(category: string) {
    return phosphorusSourceOf(this.guidelines, category, this.config.allowDraft);
  }

  /** Development flag: draft / requires_approval content may run (never in production). */
  get allowDraft(): boolean {
    return this.config.allowDraft;
  }

  /** Food-choice lists for a menu: approved rules only, unless the development flag (CLAUDE.md §7). */
  foodChoice(ctx: { profiles: readonly string[]; potassiumHigh: boolean; hba1cPercent: number | null; stoneType: string | null; stoneFindings: readonly string[]; answers?: Readonly<Record<string, unknown>> }): FoodChoice {
    return foodChoices(this.guidelines, { ...ctx, allowUnapproved: this.config.allowDraft });
  }

  /** Early phase: after `earlyReconfirmMonths` from the transplant date (else from when it was set) the doctor reconfirms; never moved automatically. */
  private transplantView(phase: TransplantPhaseRow | null, txDate: Answer | undefined, now: Date) {
    const months = this.guidelines.transplant?.earlyReconfirmMonths ?? null;
    const date = str(txDate);
    const from = date && !Number.isNaN(Date.parse(date)) ? new Date(date) : (phase?.createdAt ?? null);
    let reconfirmDue = false;
    if (phase?.phase === 'early' && months !== null && from) {
      const due = new Date(from);
      due.setUTCMonth(due.getUTCMonth() + months);
      reconfirmDue = now >= due && phase.createdAt < due;
    }
    return { phase: phase?.phase ?? null, note: phase?.note ?? null, setAt: phase?.createdAt ?? null, reconfirmDue };
  }

  async setIndividualTarget(patientId: string, input: IndividualTargetInput, doctorUserId: string, now: Date) {
    await this.patients.get(patientId);
    // A prescription-only range of the reference is prescribed exactly as approved; VLPD needs keto-analogues (owner 2026-12-20).
    if (input.ruleId) {
      const rule = this.guidelines.protein.flatMap((r) => r.prescriptionOnlyRange).find((x) => x.governance.id === input.ruleId);
      if (input.nutrient !== 'protein' || !rule || rule.perKg.min !== input.minPerKg || rule.perKg.max !== input.maxPerKg) {
        throw new PrescriptionError(msg('prescription_rule_unknown'), 'prescription_rule_unknown');
      }
      if (rule.requiresKetoAnalogues && input.ketoAnalogues !== true) throw new PrescriptionError(msg('prescription_keto_required'), 'prescription_keto_required');
    }
    await this.plan.insertTarget(
      newRow<IndividualTargetRow>(
        {
          patientId,
          nutrient: input.nutrient,
          minPerKg: input.minPerKg,
          maxPerKg: input.maxPerKg,
          note: input.note ?? null,
          ruleId: input.ruleId ?? null,
          ketoAnalogues: input.ruleId ? (input.ketoAnalogues ?? false) : null,
          prescribedBy: doctorUserId,
        },
        now,
      ),
    );
    return this.targets(patientId, now, 'doctor');
  }

  async clearIndividualTarget(patientId: string, nutrient: 'protein' | 'energy', doctorUserId: string, now: Date) {
    await this.patients.get(patientId);
    await this.plan.insertTarget(newRow<IndividualTargetRow>({ patientId, nutrient, minPerKg: null, maxPerKg: null, note: null, ruleId: null, ketoAnalogues: null, prescribedBy: doctorUserId }, now));
    return this.targets(patientId, now, 'doctor');
  }

  async setTransplantPhase(patientId: string, input: TransplantPhaseInput, doctorUserId: string, now: Date) {
    await this.patients.get(patientId);
    await this.plan.insertPhase(newRow<TransplantPhaseRow>({ patientId, phase: input.phase, note: input.note ?? null, setBy: doctorUserId }, now));
    return this.targets(patientId, now, 'doctor');
  }

  async prescribe(patientId: string, input: NutrientPrescriptionInput, doctorUserId: string, now: Date) {
    await this.patients.get(patientId);
    await this.prescriptions.insert(newNutrientPrescription({ patientId, nutrient: input.nutrient, maxMg: input.maxMg, prescribedBy: doctorUserId }, now));
    return this.targets(patientId, now, 'doctor');
  }

  async clear(patientId: string, nutrient: 'potassium' | 'phosphorus', doctorUserId: string, now: Date) {
    await this.patients.get(patientId);
    await this.prescriptions.insert(newNutrientPrescription({ patientId, nutrient, maxMg: null, prescribedBy: doctorUserId }, now));
    return this.targets(patientId, now, 'doctor');
  }
}

/** A prescribed range that is not the approved one, or VLPD without keto-analogues → 400 with a stable code. */
export class PrescriptionError extends DomainError {
  constructor(
    message: string,
    override readonly code: 'prescription_rule_unknown' | 'prescription_keto_required',
  ) {
    super(message);
  }
}
