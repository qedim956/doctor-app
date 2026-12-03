import { Inject, Injectable } from '@nestjs/common';
import {
  type Activity,
  type Answer,
  computeNutrientTargets,
  labSignal,
  type NutrientPrescriptionInput,
  type NutrientRuleset,
} from '@clinic/domain';
import { NotFoundError } from '../../../common/errors.js';
import { DialysisService } from '../../dialysis/application/dialysis.service.js';
import { LabsService } from '../../labs/application/labs.service.js';
import { PatientsService } from '../../patients/application/patients.service.js';
import { QuestionnairesService } from '../../questionnaires/application/questionnaires.service.js';
import {
  newNutrientPrescription,
  NUTRIENT_PRESCRIPTION_REPOSITORY,
  type NutrientPrescriptionRepository,
} from '../infrastructure/nutrient-prescription.repositories.js';

export const NUTRIENT_RULESET = Symbol('NUTRIENT_RULESET');
/** Bump when the calculation changes (CLAUDE.md §8). */
export const NUTRIENT_ENGINE_VERSION = 1;

const num = (a: Answer | undefined) => (a && 'value' in a && typeof a.value === 'number' ? a.value : null);
const str = (a: Answer | undefined) => (a && 'value' in a && typeof a.value === 'string' ? a.value : null);
const ACTIVITIES: readonly Activity[] = ['low', 'moderate', 'high'];
const isActivity = (v: string | null): v is Activity => v !== null && (ACTIVITIES as readonly string[]).includes(v);

/** Daily nutrient targets per patient, from the approved ruleset and the patient's own data. */
@Injectable()
export class NutrientTargetsService {
  constructor(
    @Inject(NUTRIENT_RULESET) private readonly ruleset: NutrientRuleset,
    @Inject(NUTRIENT_PRESCRIPTION_REPOSITORY) private readonly prescriptions: NutrientPrescriptionRepository,
    private readonly questionnaires: QuestionnairesService,
    private readonly dialysis: DialysisService,
    private readonly labs: LabsService,
    private readonly patients: PatientsService,
  ) {}

  async targets(patientId: string, now: Date) {
    const state = await this.questionnaires.state(patientId, 'intake', now).catch((e: unknown) => {
      if (e instanceof NotFoundError) return null;
      throw e;
    });
    const [summary, latestLabs, prescriptions] = await Promise.all([
      this.dialysis.summary(patientId, now),
      this.labs.latest(patientId, now),
      this.prescriptions.current(patientId),
    ]);
    const answers = state?.answers ?? {};
    // Only fresh labs count as current (CLAUDE.md §6, §8).
    const fresh = (type: 'potassium' | 'phosphorus') => {
      const l = latestLabs.find((x) => x.type === type && x.freshness === 'fresh');
      return l ? { value: l.value, referenceHigh: l.referenceHigh } : null;
    };
    const activity = str(answers['core.activity']);
    const inputs = {
      profiles: state?.progress.profiles ?? [],
      stops: state?.progress.stops ?? [],
      diagnosesAnswered: answers['dx.conditions'] !== undefined,
      heightCm: num(answers['core.height']),
      weightKg: num(answers['core.weight']),
      dryWeightKg: summary.currentDryWeightKg,
      activity: isActivity(activity) ? activity : null,
      labs: {
        potassium: labSignal(fresh('potassium'), str(answers['lab.potassium'])),
        phosphorus: labSignal(fresh('phosphorus'), str(answers['lab.phosphorus'])),
      },
      prescriptions,
    };
    const result = computeNutrientTargets(this.ruleset, inputs);
    return {
      ...result,
      inputs: { ...inputs, questionnaireVersion: state?.version.version ?? null },
      ruleset: { key: this.ruleset.key, version: this.ruleset.version, status: this.ruleset.status, approvedBy: this.ruleset.approvedBy ?? null },
      engineVersion: NUTRIENT_ENGINE_VERSION,
      calculatedAt: now,
    };
  }

  async prescribe(patientId: string, input: NutrientPrescriptionInput, doctorUserId: string, now: Date) {
    await this.patients.get(patientId);
    await this.prescriptions.insert(newNutrientPrescription({ patientId, nutrient: input.nutrient, maxMg: input.maxMg, prescribedBy: doctorUserId }, now));
    return this.targets(patientId, now);
  }

  async clear(patientId: string, nutrient: 'potassium' | 'phosphorus', doctorUserId: string, now: Date) {
    await this.patients.get(patientId);
    await this.prescriptions.insert(newNutrientPrescription({ patientId, nutrient, maxMg: null, prescribedBy: doctorUserId }, now));
    return this.targets(patientId, now);
  }
}
