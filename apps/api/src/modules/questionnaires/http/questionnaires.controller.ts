import { z } from 'zod';
import { Body, Controller, Get, Param, ParseUUIDPipe, Post } from '@nestjs/common';
import { Audit } from '../../../common/audit/audit.decorator.js';
import { type SaveAnswersInput, saveAnswersSchema, msg } from '@clinic/domain';
import { type AuthUser, CurrentUser, OwnPatient } from '../../../common/auth/decorators.js';
import { ZodValidationPipe } from '../../../common/zod-validation.pipe.js';
import { QuestionnairesService } from '../application/questionnaires.service.js';

const keySchema = z.string().regex(/^[a-z][a-z0-9_]*$/, msg('questionnaire_key_invalid'));

@Controller('patients/:patientId/questionnaires/:key')
@OwnPatient()
export class QuestionnairesController {
  constructor(private readonly questionnaires: QuestionnairesService) {}

  /** Definition, current answers, known values, visible pages and progress. */
  @Get()
  @Audit('questionnaire.read')
  state(
    @Param('patientId', ParseUUIDPipe) patientId: string,
    @Param('key', new ZodValidationPipe(keySchema)) key: string,
  ) {
    return this.questionnaires.state(patientId, key, new Date());
  }

  /** Save a draft of some answers; returns the new state. */
  @Post('answers')
  @Audit('questionnaire.answers.save')
  save(
    @Param('patientId', ParseUUIDPipe) patientId: string,
    @Param('key', new ZodValidationPipe(keySchema)) key: string,
    @Body(new ZodValidationPipe(saveAnswersSchema)) body: SaveAnswersInput,
    @CurrentUser() user: AuthUser,
  ) {
    return this.questionnaires.save(patientId, key, body, user.userId, new Date());
  }
}
