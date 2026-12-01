import { Body, Controller, Delete, Get, Param, ParseUUIDPipe, Post } from '@nestjs/common';
import { type FluidPrescriptionInput, fluidPrescriptionSchema } from '@clinic/domain';
import { Audit } from '../../../common/audit/audit.decorator.js';
import { type AuthUser, CurrentUser, OwnPatient, Roles } from '../../../common/auth/decorators.js';
import { ZodValidationPipe } from '../../../common/zod-validation.pipe.js';
import { NutritionService } from '../application/nutrition.service.js';

@Controller('patients/:patientId/nutrition')
@OwnPatient()
export class NutritionController {
  constructor(private readonly nutrition: NutritionService) {}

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
