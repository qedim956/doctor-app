import { NotificationsModule } from '../notifications/notifications.module.js';
import { Module } from '@nestjs/common';
import { ConsentsModule } from '../consents/consents.module.js';
import { FoodsModule } from '../foods/foods.module.js';
import { NutritionModule } from '../nutrition/nutrition.module.js';
import { PatientsModule } from '../patients/patients.module.js';
import { QuestionnairesModule } from '../questionnaires/questionnaires.module.js';
import { RecipesModule } from '../recipes/recipes.module.js';
import { FoodCatalogService } from './application/food-catalog.service.js';
import { DISH_TEMPLATES, MEAL_PLAN_PROMPT, MEAL_VALIDATION_RULESET, MealPlansService } from './application/meal-plans.service.js';
import { MEAL_PLAN_PROVIDER, MEAL_PLAN_REPOSITORY } from './domain/meal-plan.js';
import { MealPlansController } from './http/meal-plans.controller.js';
import { AnthropicMealPlanProvider, readAiConfig } from './infrastructure/anthropic-meal-plan.provider.js';
import { loadDishTemplates, loadMealPlanPrompt, loadMealValidationRuleset } from './infrastructure/meal-plan-content.loader.js';
import { DrizzleMealPlanRepository } from './infrastructure/meal-plan.repositories.js';

@Module({
  imports: [NotificationsModule, ConsentsModule, NutritionModule, RecipesModule, FoodsModule, QuestionnairesModule, PatientsModule],
  controllers: [MealPlansController],
  providers: [
    MealPlansService,
    FoodCatalogService,
    { provide: MEAL_PLAN_REPOSITORY, useClass: DrizzleMealPlanRepository },
    { provide: MEAL_PLAN_PROVIDER, useFactory: () => new AnthropicMealPlanProvider(readAiConfig(process.env)) },
    { provide: MEAL_VALIDATION_RULESET, useFactory: () => loadMealValidationRuleset() },
    { provide: MEAL_PLAN_PROMPT, useFactory: () => loadMealPlanPrompt() },
    { provide: DISH_TEMPLATES, useFactory: () => loadDishTemplates() },
  ],
  exports: [FoodCatalogService, MealPlansService, NutritionModule],
})
export class MealPlansModule {}
