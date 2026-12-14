import { Body, Controller, Get, Param, ParseUUIDPipe, Post } from '@nestjs/common';
import { type CreateStoneUrinePanelInput, createStoneUrinePanelSchema, type SetStoneFindingInput, setStoneFindingSchema } from '@clinic/domain';
import { Audit } from '../../../common/audit/audit.decorator.js';
import { type AuthUser, CurrentUser, OwnPatient, Roles } from '../../../common/auth/decorators.js';
import { ZodValidationPipe } from '../../../common/zod-validation.pipe.js';
import { StonesService } from '../application/stones.service.js';

/** The patient and linked doctors read; only the doctor enters panels and confirms findings. */
@Controller('patients/:patientId/stones')
@OwnPatient()
export class StonesController {
  constructor(private readonly stones: StonesService) {}

  @Get()
  @Audit('stones.read')
  state(@Param('patientId', ParseUUIDPipe) patientId: string) {
    return this.stones.state(patientId);
  }

  @Post('urine-panels')
  @Roles('doctor')
  @Audit('stones.urine_panel.create')
  addPanel(
    @Param('patientId', ParseUUIDPipe) patientId: string,
    @Body(new ZodValidationPipe(createStoneUrinePanelSchema)) body: CreateStoneUrinePanelInput,
    @CurrentUser() user: AuthUser,
  ) {
    return this.stones.addPanel(patientId, body, user.userId, new Date());
  }

  @Post('findings')
  @Roles('doctor')
  @Audit('stones.finding.set')
  setFinding(
    @Param('patientId', ParseUUIDPipe) patientId: string,
    @Body(new ZodValidationPipe(setStoneFindingSchema)) body: SetStoneFindingInput,
    @CurrentUser() user: AuthUser,
  ) {
    return this.stones.setFinding(patientId, body, user.userId, new Date());
  }
}
