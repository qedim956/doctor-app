import { Module } from '@nestjs/common';
import { DialysisModule } from '../dialysis/dialysis.module.js';
import { LabsModule } from '../labs/labs.module.js';
import { PatientsModule } from '../patients/patients.module.js';
import { QuestionnairesModule } from '../questionnaires/questionnaires.module.js';
import { loadNutritionGuidelines, NUTRITION_GUIDELINES } from '../../common/clinical-rules/guidelines.loader.js';
import {
  NUTRITION_CONFIG,
  NutritionService,
  readNutritionConfig,
} from './application/nutrition.service.js';
import { NutrientTargetsService } from './application/nutrient-targets.service.js';
import { NutritionController } from './http/nutrition.controller.js';
import {
  DrizzleNutrientPrescriptionRepository,
  NUTRIENT_PRESCRIPTION_REPOSITORY,
} from './infrastructure/nutrient-prescription.repositories.js';
import {
  DrizzleFluidPrescriptionRepository,
  FLUID_PRESCRIPTION_REPOSITORY,
} from './infrastructure/fluid-prescription.repositories.js';

import { CLINICAL_PLAN_REPOSITORY, DrizzleClinicalPlanRepository } from './infrastructure/clinical-plan.repositories.js';
import { StonesModule } from '../stones/stones.module.js';

@Module({
  imports: [QuestionnairesModule, DialysisModule, PatientsModule, LabsModule, StonesModule],
  controllers: [NutritionController],
  providers: [
    NutritionService,
    NutrientTargetsService,
    { provide: NUTRITION_GUIDELINES, useFactory: () => loadNutritionGuidelines() },
    { provide: NUTRIENT_PRESCRIPTION_REPOSITORY, useClass: DrizzleNutrientPrescriptionRepository },
    { provide: NUTRITION_CONFIG, useFactory: () => readNutritionConfig(process.env) },
    { provide: FLUID_PRESCRIPTION_REPOSITORY, useClass: DrizzleFluidPrescriptionRepository },
    { provide: CLINICAL_PLAN_REPOSITORY, useClass: DrizzleClinicalPlanRepository },
  ],
  exports: [NutrientTargetsService, NUTRITION_GUIDELINES, NUTRITION_CONFIG],
})
export class NutritionModule {}
