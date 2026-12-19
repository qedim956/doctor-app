import { Inject, Injectable } from '@nestjs/common';
import { loadMonitoringRules } from '../../../common/clinical-rules/guidelines.loader.js';
import {
  aboveTargetWeightAlert,
  CKD_STAGES,
  type CkdStage,
  DEFAULT_TIME_ZONE,
  describeRule,
  type FluidPrescription,
  type FluidPrescriptionInput,
  type FluidResolution,
  idwgAlert,
  intakeTarget,
  localDateOf,
  type NutritionGuidelines,
  recommendFluid,
  remindToDrink,
  resolveFluid,
  ruleRuns,
  subtractMonths,
  ufRate,
  ufRateAlert,
} from '@clinic/domain';
import { NUTRITION_GUIDELINES } from '../../../common/clinical-rules/guidelines.loader.js';
import { NotFoundError } from '../../../common/errors.js';
import { DialysisService } from '../../dialysis/application/dialysis.service.js';
import { PatientsService } from '../../patients/application/patients.service.js';
import { QuestionnairesService } from '../../questionnaires/application/questionnaires.service.js';
import {
  FLUID_PRESCRIPTION_REPOSITORY,
  type FluidPrescriptionRepository,
  newPrescriptionRow,
} from '../infrastructure/fluid-prescription.repositories.js';

export const NUTRITION_CONFIG = Symbol('NUTRITION_CONFIG');

export type NutritionConfig = {
  /** Use draft (unapproved) rules. Development only (CLAUDE.md §7). Env CLINICAL_RULES_ALLOW_DRAFT=true. */
  allowDraft: boolean;
};

export function readNutritionConfig(env: NodeJS.ProcessEnv): NutritionConfig {
  return { allowDraft: env.CLINICAL_RULES_ALLOW_DRAFT === 'true' };
}

/** Bump when the calculation code changes (CLAUDE.md §8: engine version in every output).
 *  v3: nutrition-guidelines reference; no app-calculated fluid limit (2026-12-05).
 *  v4: stone-type fluid rules, CKD/transplant send the stone fluid rule to the doctor (2026-12-14). */
export const NUTRITION_ENGINE_VERSION = 4;

const isStage = (v: unknown): v is CkdStage => typeof v === 'string' && (CKD_STAGES as readonly string[]).includes(v);

/** Questionnaire field holding the diagnoses (intake content). */
const DIAGNOSES_FIELD = 'dx.conditions';

@Injectable()
export class NutritionService {
  constructor(
    @Inject(NUTRITION_GUIDELINES) private readonly guidelines: NutritionGuidelines,
    @Inject(NUTRITION_CONFIG) private readonly config: NutritionConfig,
    @Inject(FLUID_PRESCRIPTION_REPOSITORY) private readonly prescriptions: FluidPrescriptionRepository,
    private readonly questionnaires: QuestionnairesService,
    private readonly dialysis: DialysisService,
    private readonly patients: PatientsService,
  ) {}

  private get rulesetMeta() {
    const g = this.guidelines;
    return { key: g.key, version: g.version, status: g.status };
  }

  /**
   * Daily fluid for one patient: per-disease recommendations (FluidRecommendationEngine),
   * then the conflict resolver with the doctor's prescription first. Every result carries
   * its rules, sources, inputs and versions (CLAUDE.md §8).
   */
  async fluidTarget(patientId: string, now: Date) {
    const meta = { ruleset: this.rulesetMeta, engineVersion: NUTRITION_ENGINE_VERSION, calculatedAt: now };
    const prescription = await this.currentPrescription(patientId);

    let resolution: FluidResolution;
    let inputs: { questionnaireVersion: number | null; profiles: string[]; residualUrine: unknown } = {
      questionnaireVersion: null,
      profiles: [],
      residualUrine: null,
    };

    if (this.guidelines.status === 'draft' && !this.config.allowDraft && !prescription) {
      resolution = { status: 'blocked' };
    } else {
      const state = await this.questionnaires.state(patientId, 'intake', now).catch((e: unknown) => {
        if (e instanceof NotFoundError) return null;
        throw e;
      });
      const urine = await this.freshUrine(patientId, now);
      // Answer values by field (the rules compare plain values).
      const answers: Record<string, unknown> = {};
      for (const [field, a] of Object.entries(state?.answers ?? {})) if (a && 'value' in a) answers[field] = a.value;
      const { recommendations, missing, reviews, prescriptionOnly } = recommendFluid(this.guidelines, {
        profiles: state?.progress.profiles ?? [],
        ckdStage: isStage(answers['ckd.stage']) ? answers['ckd.stage'] : null,
        answers,
        allowUnapproved: this.config.allowDraft,
      });
      resolution = resolveFluid(this.guidelines, {
        stops: state?.progress.stops ?? [],
        diagnosesAnswered: state ? state.answers[DIAGNOSES_FIELD] !== undefined : false,
        recommendations,
        missing,
        reviews,
        prescriptionOnly,
        prescription,
      });
      inputs = {
        questionnaireVersion: state?.version.version ?? null,
        profiles: state?.progress.profiles ?? [],
        residualUrine: urine.record
          ? { volumeMl: urine.record.volumeMl, measuredOn: urine.record.measuredOn, fresh: urine.fresh }
          : null,
      };
    }

    return {
      resolution,
      intakeTarget: intakeTarget(resolution),
      remindToDrink: remindToDrink(resolution),
      inputs,
      ...meta,
    };
  }

  /**
   * Hemodialysis monitor: IDWG (% of target weight), estimated UF rate and weight above target.
   * Soft alerts for assessment by the dialysis team; never a diagnosis, treatment or limit change.
   */
  async idwgMonitor(patientId: string, now: Date) {
    const { idwg, currentDryWeightKg } = await this.dialysis.summary(patientId, now);
    const f = this.guidelines.fluid;
    const hd = hdWeightRules();
    const src = (gov: Parameters<typeof describeRule>[1]) => describeRule(this.guidelines.sources, gov);
    const above = ruleRuns(f.aboveTargetWeight.governance, this.config.allowDraft)
      ? aboveTargetWeightAlert(idwg, f.aboveTargetWeight.alertAboveKg, f.aboveTargetWeight.consecutiveSessions)
      : null;
    return {
      alertPercent: f.idwg.alertPercentOfTargetWeight,
      source: src(f.idwg.governance),
      ufRate: { alertAboveMlPerHourPerKg: f.ufRate.alertAboveMlPerHourPerKg, source: src(f.ufRate.governance) },
      aboveTargetWeight: { alertAboveKg: f.aboveTargetWeight.alertAboveKg, alert: above, source: src(f.aboveTargetWeight.governance) },
      ruleset: this.rulesetMeta,
      currentDryWeightKg,
      // Owner 2026-12-20: gain per day between sessions (early warning) and a stronger IDWG warning.
      perDay: hd && ruleRuns(hd.perDay.governance, this.config.allowDraft) ? { alertAtKg: hd.perDay.kgPerDay, source: src(hd.perDay.governance) } : null,
      severe: hd && ruleRuns(hd.idwgSevere.governance, this.config.allowDraft) ? { alertPercent: hd.idwgSevere.percentOfDryWeight, source: src(hd.idwgSevere.governance) } : null,
      entries: idwg.map((e) => {
        const rate = ufRate(e.idwgKg, e.durationMinutes, e.dryWeightKg);
        const perDayKg = e.idwgKg !== null && e.gapDays > 0 ? Math.round((e.idwgKg / e.gapDays) * 100) / 100 : null;
        return {
          ...e,
          alert: idwgAlert(e.percentOfDryWeight, f.idwg.alertPercentOfTargetWeight),
          severeAlert: hd && ruleRuns(hd.idwgSevere.governance, this.config.allowDraft) ? idwgAlert(e.percentOfDryWeight, hd.idwgSevere.percentOfDryWeight) : false,
          perDayKg,
          perDayAlert: hd && perDayKg !== null && ruleRuns(hd.perDay.governance, this.config.allowDraft) ? perDayKg >= hd.perDay.kgPerDay : false,
          ufRateMlPerHourPerKg: rate,
          ufRateAlert: ufRateAlert(rate, f.ufRate.alertAboveMlPerHourPerKg),
        };
      }),
    };
  }

  async prescribe(patientId: string, input: FluidPrescriptionInput, doctorUserId: string, now: Date) {
    await this.patients.get(patientId);
    await this.prescriptions.insert(
      newPrescriptionRow({ patientId, kind: input.kind, ml: input.ml, note: input.note ?? null, prescribedBy: doctorUserId }, now),
    );
    return this.fluidTarget(patientId, now);
  }

  async clearPrescription(patientId: string, doctorUserId: string, now: Date) {
    await this.patients.get(patientId);
    await this.prescriptions.insert(newPrescriptionRow({ patientId, kind: 'cleared', ml: null, note: null, prescribedBy: doctorUserId }, now));
    return this.fluidTarget(patientId, now);
  }

  private async currentPrescription(patientId: string): Promise<FluidPrescription | null> {
    const row = await this.prescriptions.latest(patientId);
    if (!row || row.kind === 'cleared' || row.ml === null) return null;
    return { kind: row.kind, ml: row.ml, prescribedBy: row.prescribedBy, prescribedAt: row.createdAt.toISOString() };
  }

  /** Latest 24-h urine and whether it is recent enough to use (outdated → not used). */
  private async freshUrine(patientId: string, now: Date) {
    const { latestUrineOutput } = await this.dialysis.summary(patientId, now);
    if (!latestUrineOutput) return { record: null, fresh: false };
    const oldest = subtractMonths(localDateOf(now, DEFAULT_TIME_ZONE), this.guidelines.fluid.residualUrineFreshness.months);
    return { record: latestUrineOutput, fresh: latestUrineOutput.measuredOn >= oldest };
  }
}

let hdRules: ReturnType<typeof loadMonitoringRules>['hemodialysisWeight'] | null = null;
/** Hemodialysis weight signals of the monitoring rules (approved content), loaded once. */
function hdWeightRules() {
  hdRules ??= loadMonitoringRules().hemodialysisWeight ?? null;
  return hdRules;
}
