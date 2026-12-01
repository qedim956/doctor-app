import { Module } from '@nestjs/common';
import { LabsModule } from '../labs/labs.module.js';
import { PatientsModule } from '../patients/patients.module.js';
import {
  QUESTIONNAIRE_CONFIG,
  QuestionnairesService,
  readQuestionnaireConfig,
} from './application/questionnaires.service.js';
import {
  QUESTIONNAIRE_ANSWER_REPOSITORY,
  QUESTIONNAIRE_VERSION_REPOSITORY,
} from './domain/questionnaire.repositories.js';
import { QuestionnairesController } from './http/questionnaires.controller.js';
import {
  DrizzleQuestionnaireAnswerRepository,
  DrizzleQuestionnaireVersionRepository,
} from './infrastructure/drizzle-questionnaire.repositories.js';

@Module({
  imports: [PatientsModule, LabsModule],
  controllers: [QuestionnairesController],
  providers: [
    QuestionnairesService,
    { provide: QUESTIONNAIRE_CONFIG, useFactory: () => readQuestionnaireConfig(process.env) },
    { provide: QUESTIONNAIRE_VERSION_REPOSITORY, useClass: DrizzleQuestionnaireVersionRepository },
    { provide: QUESTIONNAIRE_ANSWER_REPOSITORY, useClass: DrizzleQuestionnaireAnswerRepository },
  ],
  exports: [QuestionnairesService],
})
export class QuestionnairesModule {}
