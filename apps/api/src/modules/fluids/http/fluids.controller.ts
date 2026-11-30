import { Body, Controller, Get, Param, ParseUUIDPipe, Post } from '@nestjs/common';
import { type CreateFluidIntakeInput, createFluidIntakeSchema } from '@clinic/domain';
import { OwnPatient } from '../../../common/auth/decorators.js';
import { ZodValidationPipe } from '../../../common/zod-validation.pipe.js';
import { FluidsService } from '../application/fluids.service.js';

@Controller('patients/:patientId/fluids')
@OwnPatient()
export class FluidsController {
  constructor(private readonly fluids: FluidsService) {}

  @Post()
  create(
    @Param('patientId', ParseUUIDPipe) patientId: string,
    @Body(new ZodValidationPipe(createFluidIntakeSchema)) body: CreateFluidIntakeInput,
  ) {
    return this.fluids.add(
      patientId,
      {
        amountMl: body.amountMl,
        consumedAt: body.consumedAt === undefined ? undefined : new Date(body.consumedAt),
      },
      new Date(),
    );
  }

  @Get('today')
  today(@Param('patientId', ParseUUIDPipe) patientId: string) {
    return this.fluids.today(patientId, new Date());
  }
}
