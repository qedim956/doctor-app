import { Module } from '@nestjs/common';
import { MealPlansModule } from '../meal-plans/meal-plans.module.js';
import { PatientsModule } from '../patients/patients.module.js';
import { FoodLogsService } from './application/food-logs.service.js';
import { FOOD_LOG_REPOSITORY } from './domain/food-log.js';
import { FoodLogsController } from './http/food-logs.controller.js';
import { DrizzleFoodLogRepository } from './infrastructure/food-log.repositories.js';

@Module({
  imports: [MealPlansModule, PatientsModule],
  controllers: [FoodLogsController],
  providers: [FoodLogsService, { provide: FOOD_LOG_REPOSITORY, useClass: DrizzleFoodLogRepository }],
  exports: [FoodLogsService],
})
export class FoodLogsModule {}
