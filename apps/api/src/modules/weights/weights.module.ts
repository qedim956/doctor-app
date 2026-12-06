import { Module } from '@nestjs/common';
import { PatientsModule } from '../patients/patients.module.js';
import { WeightsService } from './application/weights.service.js';
import { WEIGHT_REPOSITORY } from './domain/weight-record.js';
import { WeightsController } from './http/weights.controller.js';
import { DrizzleWeightRepository } from './infrastructure/weight.repositories.js';

@Module({
  imports: [PatientsModule],
  controllers: [WeightsController],
  providers: [WeightsService, { provide: WEIGHT_REPOSITORY, useClass: DrizzleWeightRepository }],
  exports: [WeightsService],
})
export class WeightsModule {}
