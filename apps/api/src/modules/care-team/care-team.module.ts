import { NotificationsModule } from '../notifications/notifications.module.js';
import { Module } from '@nestjs/common';
import { PatientsModule } from '../patients/patients.module.js';
import { CareTeamService } from './application/care-team.service.js';
import { DOCTOR_PROFILE_REPOSITORY, LINK_REQUEST_REPOSITORY } from './domain/care-team.js';
import { CareTeamController, DoctorRequestsController, DoctorsController } from './http/care-team.controllers.js';
import { DrizzleDoctorProfileRepository, DrizzleLinkRequestRepository } from './infrastructure/care-team.repositories.js';

@Module({
  imports: [PatientsModule, NotificationsModule],
  controllers: [DoctorsController, CareTeamController, DoctorRequestsController],
  providers: [
    CareTeamService,
    { provide: DOCTOR_PROFILE_REPOSITORY, useClass: DrizzleDoctorProfileRepository },
    { provide: LINK_REQUEST_REPOSITORY, useClass: DrizzleLinkRequestRepository },
  ],
  exports: [CareTeamService],
})
export class CareTeamModule {}
