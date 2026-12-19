import { Body, Controller, Get, Param, ParseUUIDPipe, Post, Query } from '@nestjs/common';
import {
  type CreateBloodPressureInput,
  createBloodPressureSchema,
  type CreateGlucoseInput,
  createGlucoseSchema,
  type CreateUrinePhInput,
  createUrinePhSchema,
  type PageQuery,
  pageQuerySchema,
} from '@clinic/domain';
import { Audit } from '../../../common/audit/audit.decorator.js';
import { type AuthUser, CurrentUser, OwnPatient } from '../../../common/auth/decorators.js';
import { ZodValidationPipe } from '../../../common/zod-validation.pipe.js';
import { VitalsService } from '../application/vitals.service.js';

/** The patient and their linked doctors can read and add measurements. */
@Controller('patients/:patientId')
@OwnPatient()
export class VitalsController {
  constructor(private readonly vitals: VitalsService) {}

  @Get('blood-pressure')
  @Audit('blood_pressure.read')
  bloodPressure(@Param('patientId', ParseUUIDPipe) patientId: string, @Query(new ZodValidationPipe(pageQuerySchema)) page: PageQuery) {
    return this.vitals.bloodPressure(patientId, page);
  }

  @Post('blood-pressure')
  @Audit('blood_pressure.create')
  addBloodPressure(
    @Param('patientId', ParseUUIDPipe) patientId: string,
    @Body(new ZodValidationPipe(createBloodPressureSchema)) body: CreateBloodPressureInput,
    @CurrentUser() user: AuthUser,
  ) {
    return this.vitals.addBloodPressure(patientId, body, user.userId, new Date());
  }

  @Get('glucose')
  @Audit('glucose.read')
  glucose(@Param('patientId', ParseUUIDPipe) patientId: string, @Query(new ZodValidationPipe(pageQuerySchema)) page: PageQuery) {
    return this.vitals.glucose(patientId, page);
  }

  @Post('glucose')
  @Audit('glucose.create')
  addGlucose(
    @Param('patientId', ParseUUIDPipe) patientId: string,
    @Body(new ZodValidationPipe(createGlucoseSchema)) body: CreateGlucoseInput,
    @CurrentUser() user: AuthUser,
  ) {
    return this.vitals.addGlucose(patientId, body, user.userId, new Date());
  }

  @Get('urine-ph')
  @Audit('urine_ph.read')
  urinePh(@Param('patientId', ParseUUIDPipe) patientId: string, @Query(new ZodValidationPipe(pageQuerySchema)) page: PageQuery) {
    return this.vitals.urinePh(patientId, page);
  }

  @Post('urine-ph')
  @Audit('urine_ph.create')
  addUrinePh(
    @Param('patientId', ParseUUIDPipe) patientId: string,
    @Body(new ZodValidationPipe(createUrinePhSchema)) body: CreateUrinePhInput,
    @CurrentUser() user: AuthUser,
  ) {
    return this.vitals.addUrinePh(patientId, body, user.userId, new Date());
  }
}
