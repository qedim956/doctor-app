import { Module } from '@nestjs/common';
import { DialysisModule } from '../dialysis/dialysis.module.js';
import { PatientsModule } from '../patients/patients.module.js';
import { QuestionnairesModule } from '../questionnaires/questionnaires.module.js';
import {
  FLUID_RULESET,
  NUTRITION_CONFIG,
  NutritionService,
  readNutritionConfig,
} from './application/nutrition.service.js';
import { NutritionController } from './http/nutrition.controller.js';
import { loadFluidRuleset } from './infrastructure/fluid-ruleset.loader.js';
import {
  DrizzleFluidPrescriptionRepository,
  FLUID_PRESCRIPTION_REPOSITORY,
} from './infrastructure/fluid-prescription.repositories.js';

@Module({
  imports: [QuestionnairesModule, DialysisModule, PatientsModule],
  controllers: [NutritionController],
  providers: [
    NutritionService,
    { provide: FLUID_RULESET, useFactory: () => loadFluidRuleset() },
    { provide: NUTRITION_CONFIG, useFactory: () => readNutritionConfig(process.env) },
    { provide: FLUID_PRESCRIPTION_REPOSITORY, useClass: DrizzleFluidPrescriptionRepository },
  ],
})
export class NutritionModule {}
