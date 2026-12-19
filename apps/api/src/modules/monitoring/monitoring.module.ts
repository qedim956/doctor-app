import { Module } from '@nestjs/common';
import { loadMonitoringRules, MONITORING_RULES } from '../../common/clinical-rules/guidelines.loader.js';
import { CareTeamModule } from '../care-team/care-team.module.js';
import { DialysisModule } from '../dialysis/dialysis.module.js';
import { FoodLogsModule } from '../food-logs/food-logs.module.js';
import { LabsModule } from '../labs/labs.module.js';
import { NutritionModule } from '../nutrition/nutrition.module.js';
import { PatientsModule } from '../patients/patients.module.js';
import { VitalsModule } from '../vitals/vitals.module.js';
import { WeightsModule } from '../weights/weights.module.js';
import { MonitoringService } from './application/monitoring.service.js';
import { ASSESSMENT_REPOSITORY } from './domain/assessment.js';
import { MonitoringController } from './http/monitoring.controller.js';
import { DrizzleAssessmentRepository } from './infrastructure/assessment.repositories.js';

@Module({
  imports: [PatientsModule, CareTeamModule, NutritionModule, FoodLogsModule, DialysisModule, LabsModule, WeightsModule, VitalsModule],
  controllers: [MonitoringController],
  providers: [
    MonitoringService,
    { provide: MONITORING_RULES, useFactory: () => loadMonitoringRules() },
    { provide: ASSESSMENT_REPOSITORY, useClass: DrizzleAssessmentRepository },
  ],
})
export class MonitoringModule {}
