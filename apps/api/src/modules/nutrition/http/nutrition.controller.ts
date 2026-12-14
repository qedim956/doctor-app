import { Body, Controller, Delete, Get, Param, ParseUUIDPipe, Post } from '@nestjs/common';
import { z } from 'zod';
import {
  type FluidPrescriptionInput,
  fluidPrescriptionSchema,
  NUTRIENT_PRESCRIPTION_NUTRIENTS,
  type NutrientPrescriptionInput,
  nutrientPrescriptionSchema,
} from '@clinic/domain';
import { Audit } from '../../../common/audit/audit.decorator.js';
import { type AuthUser, CurrentUser, OwnPatient, Roles } from '../../../common/auth/decorators.js';
import { ZodValidationPipe } from '../../../common/zod-validation.pipe.js';
import { NutrientTargetsService } from '../application/nutrient-targets.service.js';
import { NutritionService } from '../application/nutrition.service.js';

const nutrientParam = z.enum(NUTRIENT_PRESCRIPTION_NUTRIENTS);

@Controller('patients/:patientId/nutrition')
@OwnPatient()
export class NutritionController {
  constructor(
    private readonly nutrition: NutritionService,
    private readonly nutrients: NutrientTargetsService,
  ) {}

  /** Daily nutrient targets (protein, energy, sodium, K, P, calcium...) with sources and versions. */
  @Get('targets')
  @Audit('nutrition.targets.read')
  targets(@Param('patientId', ParseUUIDPipe) patientId: string, @CurrentUser() user: AuthUser) {
    return this.nutrients.targets(patientId, new Date(), user.role === 'doctor' ? 'doctor' : 'patient');
  }

  /** Doctor's daily limit for potassium or phosphorus. */
  @Post('nutrient-prescription')
  @Roles('doctor')
  @Audit('nutrition.nutrient_prescription.create')
  prescribeNutrient(
    @Param('patientId', ParseUUIDPipe) patientId: string,
    @Body(new ZodValidationPipe(nutrientPrescriptionSchema)) body: NutrientPrescriptionInput,
    @CurrentUser() user: AuthUser,
  ) {
    return this.nutrients.prescribe(patientId, body, user.userId, new Date());
  }

  @Delete('nutrient-prescription/:nutrient')
  @Roles('doctor')
  @Audit('nutrition.nutrient_prescription.clear')
  clearNutrient(
    @Param('patientId', ParseUUIDPipe) patientId: string,
    @Param('nutrient', new ZodValidationPipe(nutrientParam)) nutrient: z.infer<typeof nutrientParam>,
    @CurrentUser() user: AuthUser,
  ) {
    return this.nutrients.clear(patientId, nutrient, user.userId, new Date());
  }

  /** Daily fluid: resolution, intake target, rules, sources and versions (CLAUDE.md §8). */
  @Get('fluid-target')
  @Audit('nutrition.fluid_target.read')
  fluidTarget(@Param('patientId', ParseUUIDPipe) patientId: string) {
    return this.nutrition.fluidTarget(patientId, new Date());
  }

  /** IDWG with the ≥ X % monitoring alert (hemodialysis). */
  @Get('idwg')
  @Audit('nutrition.idwg.read')
  idwg(@Param('patientId', ParseUUIDPipe) patientId: string) {
    return this.nutrition.idwgMonitor(patientId, new Date());
  }

  /** Doctor's individual daily fluid prescription: overrides every calculated value. */
  @Post('fluid-prescription')
  @Roles('doctor')
  @Audit('nutrition.fluid_prescription.create')
  prescribe(
    @Param('patientId', ParseUUIDPipe) patientId: string,
    @Body(new ZodValidationPipe(fluidPrescriptionSchema)) body: FluidPrescriptionInput,
    @CurrentUser() user: AuthUser,
  ) {
    return this.nutrition.prescribe(patientId, body, user.userId, new Date());
  }

  @Delete('fluid-prescription')
  @Roles('doctor')
  @Audit('nutrition.fluid_prescription.clear')
  clear(@Param('patientId', ParseUUIDPipe) patientId: string, @CurrentUser() user: AuthUser) {
    return this.nutrition.clearPrescription(patientId, user.userId, new Date());
  }
}
