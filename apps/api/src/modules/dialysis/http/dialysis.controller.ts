import { Body, Controller, Get, Param, ParseUUIDPipe, Post } from '@nestjs/common';
import {
  type CreateDialysisSessionInput,
  createDialysisSessionSchema,
  type CreateDryWeightInput,
  createDryWeightSchema,
  createUrineOutputSchema,
} from '@clinic/domain';
import type { z } from 'zod';
import { Audit } from '../../../common/audit/audit.decorator.js';
import { type AuthUser, CurrentUser, OwnPatient } from '../../../common/auth/decorators.js';
import { ZodValidationPipe } from '../../../common/zod-validation.pipe.js';
import { DialysisService } from '../application/dialysis.service.js';

/** The patient and their linked doctors can read and add records. */
@Controller('patients/:patientId/dialysis')
@OwnPatient()
export class DialysisController {
  constructor(private readonly dialysis: DialysisService) {}

  @Get()
  @Audit('dialysis.read')
  summary(@Param('patientId', ParseUUIDPipe) patientId: string) {
    return this.dialysis.summary(patientId, new Date());
  }

  @Post('dry-weight')
  @Audit('dialysis.dry_weight.create')
  addDryWeight(
    @Param('patientId', ParseUUIDPipe) patientId: string,
    @Body(new ZodValidationPipe(createDryWeightSchema)) body: CreateDryWeightInput,
    @CurrentUser() user: AuthUser,
  ) {
    return this.dialysis.addDryWeight(patientId, body, user.userId, new Date());
  }

  @Post('sessions')
  @Audit('dialysis.session.create')
  addSession(
    @Param('patientId', ParseUUIDPipe) patientId: string,
    @Body(new ZodValidationPipe(createDialysisSessionSchema)) body: CreateDialysisSessionInput,
    @CurrentUser() user: AuthUser,
  ) {
    return this.dialysis.addSession(patientId, body, user.userId, new Date());
  }

  @Post('urine-output')
  @Audit('dialysis.urine_output.create')
  addUrineOutput(
    @Param('patientId', ParseUUIDPipe) patientId: string,
    @Body(new ZodValidationPipe(createUrineOutputSchema)) body: z.output<typeof createUrineOutputSchema>,
    @CurrentUser() user: AuthUser,
  ) {
    return this.dialysis.addUrineOutput(patientId, body, user.userId, new Date());
  }
}
