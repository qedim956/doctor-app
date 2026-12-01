import { Inject, Injectable } from '@nestjs/common';
import { type FluidRuleset, resolveFluidTarget } from '@clinic/domain';
import { NotFoundError } from '../../../common/errors.js';
import { QuestionnairesService } from '../../questionnaires/application/questionnaires.service.js';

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
export const NUTRITION_ENGINE_VERSION = 1;

/** Questionnaire field holding the diagnoses (intake content). */
const DIAGNOSES_FIELD = 'dx.conditions';

@Injectable()
export class NutritionService {
  constructor(
    @Inject(FLUID_RULESET) private readonly fluidRules: FluidRuleset,
    @Inject(NUTRITION_CONFIG) private readonly config: NutritionConfig,
    private readonly questionnaires: QuestionnairesService,
  ) {}

  /**
   * Today's fluid target for one patient, computed from their own profiles with the
   * versioned rules. Every result says which rule, source and versions it came from.
   */
  async fluidTarget(patientId: string, now: Date) {
    const ruleset = { key: this.fluidRules.key, version: this.fluidRules.version, status: this.fluidRules.status };
    const meta = { ruleset, engineVersion: NUTRITION_ENGINE_VERSION, calculatedAt: now };

    if (ruleset.status === 'draft' && !this.config.allowDraft) {
      return { status: 'blocked' as const, target: null, relevantProfiles: [], inputs: null, ...meta };
    }

    let state;
    try {
      state = await this.questionnaires.state(patientId, 'intake', now);
    } catch (e) {
      if (!(e instanceof NotFoundError)) throw e;
      return { status: 'incomplete_data' as const, target: null, relevantProfiles: [], inputs: null, ...meta };
    }

    const result = resolveFluidTarget(this.fluidRules, {
      profiles: state.progress.profiles,
      stops: state.progress.stops,
      diagnosesAnswered: state.answers[DIAGNOSES_FIELD] !== undefined,
    });
    return {
      ...result,
      inputs: { questionnaireVersion: state.version.version, profiles: state.progress.profiles },
      ...meta,
    };
  }
}
