import { z } from 'zod';
import {
  Body,
  Controller,
  Get,
  Param,
  ParseUUIDPipe,
  Post,
  Query,
} from '@nestjs/common';
import { Audit } from '../../../common/audit/audit.decorator.js';
import { LabsService } from '../application/labs.service.js';
import { type AuthUser, CurrentUser, OwnPatient, Roles } from '../../../common/auth/decorators.js';
import { ZodValidationPipe } from '../../../common/zod-validation.pipe.js';
import {
  type CreateLabInput,
  createLabSchema,
  LAB_TYPES,
  type LabType,
  type PageQuery,
  pageQuerySchema,
} from '@clinic/domain';

const labTypeQuerySchema = z.enum(LAB_TYPES).optional();

@Controller('patients/:patientId/labs')
@OwnPatient()
export class LabsController {
  constructor(private readonly labs: LabsService) {}

  @Post()
  @Audit('labs.create')
  create(
    @Param('patientId', ParseUUIDPipe) patientId: string,
    @Body(new ZodValidationPipe(createLabSchema)) body: CreateLabInput,
    @CurrentUser() user: AuthUser,
  ) {
    return this.labs.add(patientId, { ...body, takenAt: new Date(body.takenAt) }, user, new Date());
  }

  /** Doctor confirms a result (CLAUDE.md §6 verification status). */
  @Post(':labId/verify')
  @Roles('doctor')
  @Audit('labs.verify')
  verify(
    @Param('patientId', ParseUUIDPipe) patientId: string,
    @Param('labId', ParseUUIDPipe) labId: string,
    @CurrentUser() user: AuthUser,
  ) {
    return this.labs.verify(patientId, labId, user.userId, new Date());
  }

  @Get()
  @Audit('labs.read')
  list(
    @Param('patientId', ParseUUIDPipe) patientId: string,
    @Query(new ZodValidationPipe(pageQuerySchema)) page: PageQuery,
    @Query('type', new ZodValidationPipe(labTypeQuerySchema)) type?: LabType,
  ) {
    return this.labs.list(patientId, new Date(), type, page);
  }

  @Get('summary')
  @Audit('labs.summary.read')
  summary(@Param('patientId', ParseUUIDPipe) patientId: string, @CurrentUser() user: AuthUser) {
    return this.labs.summary(patientId, user, new Date());
  }
}
