import { Module } from '@nestjs/common';
import { DbModule } from './db/db.module.js';
import { AppController } from './app.controller.js';
import { AppService } from './app.service.js';
import { PatientsModule } from './modules/patients/patients.module.js';
import { LabsModule } from './modules/labs/labs.module.js';
import { FluidsModule } from './modules/fluids/fluids.module.js';
import { AuditModule } from './modules/audit/audit.module.js';
import { AuthModule } from './modules/auth/auth.module.js';
import { AdminModule } from './modules/admin/admin.module.js';
import { CareTeamModule } from './modules/care-team/care-team.module.js';
import { ClinicalNotesModule } from './modules/clinical-notes/clinical-notes.module.js';
import { MonitoringModule } from './modules/monitoring/monitoring.module.js';
import { StonesModule } from './modules/stones/stones.module.js';
import { WeightsModule } from './modules/weights/weights.module.js';
import { VitalsModule } from './modules/vitals/vitals.module.js';
import { OpenApiModule } from './common/openapi/openapi.module.js';
import { NutritionModule } from './modules/nutrition/nutrition.module.js';
import { DialysisModule } from './modules/dialysis/dialysis.module.js';
import { FoodsModule } from './modules/foods/foods.module.js';
import { RecipesModule } from './modules/recipes/recipes.module.js';
import { MealPlansModule } from './modules/meal-plans/meal-plans.module.js';
import { FoodLogsModule } from './modules/food-logs/food-logs.module.js';
import { ConsentsModule } from './modules/consents/consents.module.js';
import { NotificationsModule } from './modules/notifications/notifications.module.js';
import { AssistantModule } from './modules/assistant/assistant.module.js';
import { QuestionnairesModule } from './modules/questionnaires/questionnaires.module.js';

@Module({
  imports: [DbModule, AuditModule, AuthModule, PatientsModule, LabsModule, FluidsModule, QuestionnairesModule, CareTeamModule, ClinicalNotesModule, NutritionModule, DialysisModule, FoodsModule, RecipesModule, MealPlansModule, FoodLogsModule, AssistantModule, ConsentsModule, NotificationsModule, MonitoringModule, WeightsModule, StonesModule, VitalsModule, AdminModule, OpenApiModule],
  controllers: [AppController],
  providers: [AppService],
})
export class AppModule {}