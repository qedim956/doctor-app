import { Module } from '@nestjs/common';
import { PatientsModule } from '../patients/patients.module.js';
import { ConsentsService } from './application/consents.service.js';
import { CONSENT_DOCUMENTS, CONSENT_REPOSITORY } from './domain/consent.js';
import { ConsentsController } from './http/consents.controller.js';
import { DrizzleConsentRepository, loadConsentDocuments } from './infrastructure/consent.repositories.js';

@Module({
  imports: [PatientsModule],
  controllers: [ConsentsController],
  providers: [
    ConsentsService,
    { provide: CONSENT_REPOSITORY, useClass: DrizzleConsentRepository },
    { provide: CONSENT_DOCUMENTS, useFactory: () => loadConsentDocuments() },
  ],
  exports: [ConsentsService],
})
export class ConsentsModule {}
