import { Body, Controller, Get, Param, ParseUUIDPipe, Post } from '@nestjs/common';
import { type CreateWeightInput, createWeightSchema } from '@clinic/domain';
import { Audit } from '../../../common/audit/audit.decorator.js';
import { type AuthUser, CurrentUser, OwnPatient } from '../../../common/auth/decorators.js';
import { ZodValidationPipe } from '../../../common/zod-validation.pipe.js';
import { WeightsService } from '../application/weights.service.js';

/** The patient and their linked doctors can read and add weights. */
@Controller('patients/:patientId/weights')
@OwnPatient()
export class WeightsController {
  constructor(private readonly weights: WeightsService) {}

  @Get()
  @Audit('weights.read')
  history(@Param('patientId', ParseUUIDPipe) patientId: string) {
    return this.weights.history(patientId);
  }

  @Post()
  @Audit('weights.create')
  add(
    @Param('patientId', ParseUUIDPipe) patientId: string,
    @Body(new ZodValidationPipe(createWeightSchema)) body: CreateWeightInput,
    @CurrentUser() user: AuthUser,
  ) {
    return this.weights.add(patientId, body, user.userId, new Date());
  }
}
