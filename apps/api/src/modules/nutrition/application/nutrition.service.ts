import { Inject, Injectable } from '@nestjs/common';
import {
  DEFAULT_TIME_ZONE,
  type FluidPrescription,
  type FluidPrescriptionInput,
  type FluidResolution,
  type FluidRuleset,
  idwgAlert,
  intakeTarget,
  localDateOf,
  recommendFluid,
  remindToDrink,
  resolveFluid,
  subtractMonths,
} from '@clinic/domain';
import { NotFoundError } from '../../../common/errors.js';
import { DialysisService } from '../../dialysis/application/dialysis.service.js';
import { PatientsService } from '../../patients/application/patients.service.js';
import { QuestionnairesService } from '../../questionnaires/application/questionnaires.service.js';
import {
  FLUID_PRESCRIPTION_REPOSITORY,
  type FluidPrescriptionRepository,
  newPrescriptionRow,
} from '../infrastructure/fluid-prescription.repositories.js';

export const FLUID_RULESET = Symbol('FLUID_RULESET');
export const NUTRITION_CONFIG = Symbol('NUTRITION_CONFIG');

export type NutritionConfig = {
  /** Use draft (unapproved) rules. Development only (CLAUDE.md §7). Env CLINICAL_RULES_ALLOW_DRAFT=true. */
  allowDraft: boolean;
};

export function readNutritionConfig(env: NodeJS.ProcessEnv): NutritionConfig {
  return { allowDraft: env.CLINICAL_RULES_ALLOW_DRAFT === 'true' };
}

/** Bump when the calculation code changes (CLAUDE.md §8: engine version in every output). */
export const NUTRITION_ENGINE_VERSION = 2;

/** Questionnaire field holding the diagnoses (intake content). */
const DIAGNOSES_FIELD = 'dx.conditions';

@Injectable()
export class NutritionService {
  constructor(
    @Inject(FLUID_RULESET) private readonly fluidRules: FluidRuleset,
    @Inject(NUTRITION_CONFIG) private readonly config: NutritionConfig,
    @Inject(FLUID_PRESCRIPTION_REPOSITORY) private readonly prescriptions: FluidPrescriptionRepository,
    private readonly questionnaires: QuestionnairesService,
    private readonly dialysis: DialysisService,
    private readonly patients: PatientsService,
  ) {}

  private get rulesetMeta() {
    const r = this.fluidRules;
    return { key: r.key, version: r.version, status: r.status };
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

    if (this.fluidRules.status === 'draft' && !this.config.allowDraft && !prescription) {
      resolution = { status: 'blocked' };
    } else {
      const state = await this.questionnaires.state(patientId, 'intake', now).catch((e: unknown) => {
        if (e instanceof NotFoundError) return null;
        throw e;
      });
      const urine = await this.freshUrine(patientId, now);
      const { recommendations, missing } = recommendFluid(this.fluidRules, {
        profiles: state?.progress.profiles ?? [],
        residualUrineMl: urine.fresh ? urine.record?.volumeMl ?? null : null,
      });
      resolution = resolveFluid({
        stops: state?.progress.stops ?? [],
        diagnosesAnswered: state ? state.answers[DIAGNOSES_FIELD] !== undefined : false,
        recommendations,
        missing,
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

  /** InterdialyticWeightGainMonitor: IDWG entries with the ≥ X % alert. Separate from the allowance. */
  async idwgMonitor(patientId: string, now: Date) {
    const { idwg, currentDryWeightKg } = await this.dialysis.summary(patientId, now);
    const { alertPercent, source } = this.fluidRules.idwg;
    return {
      alertPercent,
      source,
      ruleset: this.rulesetMeta,
      currentDryWeightKg,
      entries: idwg.map((e) => ({ ...e, alert: idwgAlert(e.percentOfDryWeight, alertPercent) })),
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
    const oldest = subtractMonths(localDateOf(now, DEFAULT_TIME_ZONE), this.fluidRules.urineFreshnessMonths);
    return { record: latestUrineOutput, fresh: latestUrineOutput.measuredOn >= oldest };
  }
}
