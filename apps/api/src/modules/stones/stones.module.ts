import { Module } from '@nestjs/common';
import { loadNutritionGuidelines, NUTRITION_GUIDELINES } from '../../common/clinical-rules/guidelines.loader.js';
import { PatientsModule } from '../patients/patients.module.js';
import { StonesService } from './application/stones.service.js';
import { STONE_REPOSITORY } from './domain/stone-records.js';
import { StonesController } from './http/stones.controller.js';
import { DrizzleStoneRepository } from './infrastructure/stones.repositories.js';

@Module({
  imports: [PatientsModule],
  controllers: [StonesController],
  providers: [
    StonesService,
    { provide: STONE_REPOSITORY, useClass: DrizzleStoneRepository },
    { provide: NUTRITION_GUIDELINES, useFactory: () => loadNutritionGuidelines() },
  ],
  exports: [StonesService],
})
export class StonesModule {}
