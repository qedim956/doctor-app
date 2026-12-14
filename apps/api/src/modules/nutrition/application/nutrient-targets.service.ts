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
  phosphorusSourceOf,
  stoneGuidance,
} from '@clinic/domain';
import { NUTRITION_GUIDELINES } from '../../../common/clinical-rules/guidelines.loader.js';
import { NotFoundError } from '../../../common/errors.js';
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
import { NUTRITION_CONFIG, type NutritionConfig } from './nutrition.service.js';

/** Bump when the calculation changes (CLAUDE.md §8). v2: nutrition-guidelines reference (2026-12-05). v3: several prescription-only protein ranges, HbA1c and stone type in food choice, protein at the range maximum when albumin is low (2026-12-13). v4: stone-type sodium and animal-protein rules, stone guidance (2026-12-14). v5: doctor-confirmed stone findings (2026-12-14). */
export const NUTRIENT_ENGINE_VERSION = 5;

const num = (a: Answer | undefined) => (a && 'value' in a && typeof a.value === 'number' ? a.value : null);
const str = (a: Answer | undefined) => (a && 'value' in a && typeof a.value === 'string' ? a.value : null);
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
  ) {}

  async targets(patientId: string, now: Date, audience: 'patient' | 'doctor' = 'patient') {
    const state = await this.questionnaires.state(patientId, 'intake', now).catch((e: unknown) => {
      if (e instanceof NotFoundError) return null;
      throw e;
    });
    const [summary, latestLabs, prescriptions, stoneFindings] = await Promise.all([
      this.dialysis.summary(patientId, now),
      this.labs.latest(patientId, now),
      this.prescriptions.current(patientId),
      this.stones.confirmedFindings(patientId),
    ]);
    const answers = state?.answers ?? {};
    // Only fresh labs count as current (CLAUDE.md §6, §8).
    const fresh = (type: 'potassium' | 'phosphorus') => {
      const l = latestLabs.find((x) => x.type === type && x.freshness === 'fresh');
      return l ? { value: l.value, referenceHigh: l.referenceHigh } : null;
    };
    // HbA1c relieves the diabetes food list only when fresh (CLAUDE.md §6; food_choice.diabetes.*).
    const hba1c = latestLabs.find((x) => x.type === 'hba1c' && x.freshness === 'fresh');
    // Low albumin only against the laboratory's own lower limit, and only when fresh (no app number).
    const albumin = latestLabs.find((x) => x.type === 'albumin' && x.freshness === 'fresh');
    const albuminLow = !!albumin && albumin.referenceLow !== null && albumin.value < albumin.referenceLow;
    const stage = str(answers['ckd.stage']);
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
      allowUnapproved: this.config.allowDraft,
    };
    const g = this.guidelines;
    const result =
      g.status === 'draft' && !this.config.allowDraft
        ? { status: 'blocked' as const, weight: null, targets: [] as [] }
        : computeNutrientTargets(g, inputs);
    // Doctor-only reminders (e.g. drugs) are left out of the patient's own view.
    const guidance = stoneGuidance(g, { profiles: inputs.profiles, stoneType: inputs.stoneType, stoneFindings, allowUnapproved: this.config.allowDraft });
    return {
      ...result,
      stoneGuidance: audience === 'doctor' ? guidance : guidance.filter((x) => x.audience === 'patient'),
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
  foodChoice(ctx: { profiles: readonly string[]; potassiumHigh: boolean; hba1cPercent: number | null; stoneType: string | null; stoneFindings: readonly string[] }): FoodChoice {
    return foodChoices(this.guidelines, { ...ctx, allowUnapproved: this.config.allowDraft });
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
