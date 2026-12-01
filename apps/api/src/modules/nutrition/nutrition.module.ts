import { Module } from '@nestjs/common';
import { QuestionnairesModule } from '../questionnaires/questionnaires.module.js';
import {
  FLUID_RULESET,
  NUTRITION_CONFIG,
  NutritionService,
  readNutritionConfig,
} from './application/nutrition.service.js';
import { NutritionController } from './http/nutrition.controller.js';
import { loadFluidRuleset } from './infrastructure/fluid-ruleset.loader.js';

@Module({
  imports: [QuestionnairesModule],
  controllers: [NutritionController],
  providers: [
    NutritionService,
    { provide: FLUID_RULESET, useFactory: () => loadFluidRuleset() },
    { provide: NUTRITION_CONFIG, useFactory: () => readNutritionConfig(process.env) },
  ],
})
export class NutritionModule {}
