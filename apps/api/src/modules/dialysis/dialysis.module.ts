import { Module } from '@nestjs/common';
import { PatientsModule } from '../patients/patients.module.js';
import { DialysisService } from './application/dialysis.service.js';
import { DIALYSIS_REPOSITORY } from './domain/dialysis-records.js';
import { DialysisController } from './http/dialysis.controller.js';
import { DrizzleDialysisRepository } from './infrastructure/dialysis.repositories.js';

@Module({
  imports: [PatientsModule],
  controllers: [DialysisController],
  providers: [DialysisService, { provide: DIALYSIS_REPOSITORY, useClass: DrizzleDialysisRepository }],
  exports: [DialysisService],
})
export class DialysisModule {}
