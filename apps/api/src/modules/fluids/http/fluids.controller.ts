import { Body, Controller, Get, HttpCode, Param, ParseUUIDPipe, Post } from '@nestjs/common';
import { Audit } from '../../../common/audit/audit.decorator.js';
import { createFluidIntakeSchema, type ParsedFluidIntakeInput } from '@clinic/domain';
import { type AuthUser, CurrentUser, OwnPatient } from '../../../common/auth/decorators.js';
import { ZodValidationPipe } from '../../../common/zod-validation.pipe.js';
import { FluidsService } from '../application/fluids.service.js';

@Controller('patients/:patientId/fluids')
@OwnPatient()
export class FluidsController {
  constructor(private readonly fluids: FluidsService) {}

  @Post()
  @Audit('fluids.create')
  create(
    @Param('patientId', ParseUUIDPipe) patientId: string,
    @Body(new ZodValidationPipe(createFluidIntakeSchema)) body: ParsedFluidIntakeInput,
  ) {
    return this.fluids.add(
      patientId,
      {
        amountMl: body.amountMl,
        source: body.source,
        consumedAt: body.consumedAt === undefined ? undefined : new Date(body.consumedAt),
      },
      new Date(),
    );
  }

  /** Undo (not delete): the entry stays in the history but stops counting. */
  @Post(':intakeId/void')
  @HttpCode(204)
  @Audit('fluids.void')
  async void(
    @Param('patientId', ParseUUIDPipe) patientId: string,
    @Param('intakeId', ParseUUIDPipe) intakeId: string,
    @CurrentUser() user: AuthUser,
  ) {
    await this.fluids.void(patientId, intakeId, user.userId, new Date());
  }

  /** Last 7 local days, oldest first. */
  @Get('week')
  @Audit('fluids.read')
  week(@Param('patientId', ParseUUIDPipe) patientId: string) {
    return this.fluids.week(patientId, new Date());
  }

  @Get('today')
  @Audit('fluids.read')
  today(@Param('patientId', ParseUUIDPipe) patientId: string) {
    return this.fluids.today(patientId, new Date());
  }
}
