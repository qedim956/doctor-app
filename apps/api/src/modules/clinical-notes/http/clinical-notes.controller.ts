import { Body, Controller, Get, Param, ParseUUIDPipe, Post, Query } from '@nestjs/common';
import { type CreateClinicalNoteInput, createClinicalNoteSchema, type PageQuery, pageQuerySchema } from '@clinic/domain';
import { Audit } from '../../../common/audit/audit.decorator.js';
import { type AuthUser, CurrentUser, OwnPatient, Roles } from '../../../common/auth/decorators.js';
import { ZodValidationPipe } from '../../../common/zod-validation.pipe.js';
import { ClinicalNotesService } from '../application/clinical-notes.service.js';

/** Doctors linked to the patient only; patients do not see these notes (for now). */
@Controller('patients/:patientId/notes')
@Roles('doctor')
@OwnPatient()
export class ClinicalNotesController {
  constructor(private readonly notes: ClinicalNotesService) {}

  @Get()
  @Audit('notes.read')
  list(@Param('patientId', ParseUUIDPipe) patientId: string, @Query(new ZodValidationPipe(pageQuerySchema)) page: PageQuery) {
    return this.notes.list(patientId, page);
  }

  @Post()
  @Audit('notes.create')
  add(
    @Param('patientId', ParseUUIDPipe) patientId: string,
    @Body(new ZodValidationPipe(createClinicalNoteSchema)) body: CreateClinicalNoteInput,
    @CurrentUser() user: AuthUser,
  ) {
    return this.notes.add(patientId, user.userId, body.text, new Date());
  }
}
