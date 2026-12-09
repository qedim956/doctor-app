import { Module } from '@nestjs/common';
import { PatientsModule } from '../patients/patients.module.js';
import { VitalsService } from './application/vitals.service.js';
import { VITALS_REPOSITORY } from './domain/vital-records.js';
import { VitalsController } from './http/vitals.controller.js';
import { DrizzleVitalsRepository } from './infrastructure/vitals.repositories.js';

@Module({
  imports: [PatientsModule],
  controllers: [VitalsController],
  providers: [VitalsService, { provide: VITALS_REPOSITORY, useClass: DrizzleVitalsRepository }],
  exports: [VitalsService],
})
export class VitalsModule {}
