import { Body, Controller, Get, Param, ParseUUIDPipe, Post } from '@nestjs/common';
import { createAssessmentSchema, type ParsedAssessmentInput } from '@clinic/domain';
import { Audit } from '../../../common/audit/audit.decorator.js';
import { type AuthUser, CurrentUser, OwnPatient, Roles } from '../../../common/auth/decorators.js';
import { ZodValidationPipe } from '../../../common/zod-validation.pipe.js';
import { MonitoringService } from '../application/monitoring.service.js';

@Controller('patients/:patientId/monitoring')
@OwnPatient()
export class MonitoringController {
  constructor(private readonly monitoring: MonitoringService) {}

  @Get()
  @Roles('patient', 'doctor')
  @Audit('monitoring.read')
  overview(@Param('patientId', ParseUUIDPipe) patientId: string, @CurrentUser() user: AuthUser) {
    return this.monitoring.overview(patientId, new Date(), user.role === 'doctor' ? 'doctor' : 'patient');
  }

  /** Clinician records only (SGA is never computed). */
  @Get('assessments')
  @Roles('doctor')
  @Audit('assessments.read')
  list(@Param('patientId', ParseUUIDPipe) patientId: string) {
    return this.monitoring.assessments(patientId);
  }

  @Post('assessments')
  @Roles('doctor')
  @Audit('assessments.create')
  add(
    @Param('patientId', ParseUUIDPipe) patientId: string,
    @Body(new ZodValidationPipe(createAssessmentSchema)) body: ParsedAssessmentInput,
    @CurrentUser() user: AuthUser,
  ) {
    return this.monitoring.addAssessment(patientId, body, user.userId, new Date());
  }
}
