import { Module } from '@nestjs/common';
import { CareTeamModule } from '../care-team/care-team.module.js';
import { PatientsModule } from '../patients/patients.module.js';
import { ClinicalNotesService } from './application/clinical-notes.service.js';
import { CLINICAL_NOTE_REPOSITORY } from './domain/clinical-note.js';
import { ClinicalNotesController } from './http/clinical-notes.controller.js';
import { DrizzleClinicalNoteRepository } from './infrastructure/clinical-note.repositories.js';

@Module({
  imports: [PatientsModule, CareTeamModule],
  controllers: [ClinicalNotesController],
  providers: [ClinicalNotesService, { provide: CLINICAL_NOTE_REPOSITORY, useClass: DrizzleClinicalNoteRepository }],
})
export class ClinicalNotesModule {}
