import { Controller, Get, Param, ParseUUIDPipe } from '@nestjs/common';
import { Audit } from '../../../common/audit/audit.decorator.js';
import { OwnPatient } from '../../../common/auth/decorators.js';
import { NutritionService } from '../application/nutrition.service.js';

@Controller('patients/:patientId/nutrition')
@OwnPatient()
export class NutritionController {
  constructor(private readonly nutrition: NutritionService) {}

  /** Daily fluid target with its rule, source and versions (CLAUDE.md §8). */
  @Get('fluid-target')
  @Audit('nutrition.fluid_target.read')
  fluidTarget(@Param('patientId', ParseUUIDPipe) patientId: string) {
    return this.nutrition.fluidTarget(patientId, new Date());
  }
}
