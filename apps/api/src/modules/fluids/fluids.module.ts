import { Module } from '@nestjs/common';
import { FoodLogsModule } from '../food-logs/food-logs.module.js';
import { PatientsModule } from '../patients/patients.module.js';
import { FluidsService } from './application/fluids.service.js';
import { FLUID_INTAKE_REPOSITORY } from './domain/fluid-intake.repository.js';
import { FluidsController } from './http/fluids.controller.js';
import { DrizzleFluidIntakeRepository } from './infrastructure/drizzle-fluid-intake.repository.js';

@Module({
  imports: [PatientsModule, FoodLogsModule],
  controllers: [FluidsController],
  providers: [
    FluidsService,
    { provide: FLUID_INTAKE_REPOSITORY, useClass: DrizzleFluidIntakeRepository },
  ],
  exports: [FluidsService],
})
export class FluidsModule {}
