import { Module } from '@nestjs/common';
import { DialysisModule } from '../dialysis/dialysis.module.js';
import { LabsModule } from '../labs/labs.module.js';
import { PatientsModule } from '../patients/patients.module.js';
import { QuestionnairesModule } from '../questionnaires/questionnaires.module.js';
import {
  FLUID_RULESET,
  NUTRITION_CONFIG,
  NutritionService,
  readNutritionConfig,
} from './application/nutrition.service.js';
import { NUTRIENT_RULESET, NutrientTargetsService } from './application/nutrient-targets.service.js';
import { NutritionController } from './http/nutrition.controller.js';
import {
  DrizzleNutrientPrescriptionRepository,
  NUTRIENT_PRESCRIPTION_REPOSITORY,
} from './infrastructure/nutrient-prescription.repositories.js';
import { loadNutrientRuleset } from './infrastructure/nutrient-ruleset.loader.js';
import { loadFluidRuleset } from './infrastructure/fluid-ruleset.loader.js';
import {
  DrizzleFluidPrescriptionRepository,
  FLUID_PRESCRIPTION_REPOSITORY,
} from './infrastructure/fluid-prescription.repositories.js';

@Module({
  imports: [QuestionnairesModule, DialysisModule, PatientsModule, LabsModule],
  controllers: [NutritionController],
  providers: [
    NutritionService,
    NutrientTargetsService,
    { provide: NUTRIENT_RULESET, useFactory: () => loadNutrientRuleset() },
    { provide: NUTRIENT_PRESCRIPTION_REPOSITORY, useClass: DrizzleNutrientPrescriptionRepository },
    { provide: FLUID_RULESET, useFactory: () => loadFluidRuleset() },
    { provide: NUTRITION_CONFIG, useFactory: () => readNutritionConfig(process.env) },
    { provide: FLUID_PRESCRIPTION_REPOSITORY, useClass: DrizzleFluidPrescriptionRepository },
  ],
  exports: [NutrientTargetsService],
})
export class NutritionModule {}
