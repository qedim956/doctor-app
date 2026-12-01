import { Body, Controller, Delete, Get, HttpCode, Param, ParseUUIDPipe, Post, Put } from '@nestjs/common';
import {
  type CreateLinkRequestInput,
  createLinkRequestSchema,
  type DoctorProfileData,
  doctorProfileSchema,
} from '@clinic/domain';
import { Audit } from '../../../common/audit/audit.decorator.js';
import { type AuthUser, CurrentUser, OwnPatient, Roles } from '../../../common/auth/decorators.js';
import { ZodValidationPipe } from '../../../common/zod-validation.pipe.js';
import { CareTeamService } from '../application/care-team.service.js';

/** Doctor directory (for patients) and the doctor's own public profile. */
@Controller('doctors')
export class DoctorsController {
  constructor(private readonly careTeam: CareTeamService) {}

  @Get()
  @Roles('patient', 'doctor')
  list() {
    return this.careTeam.directory();
  }

  @Get('me/profile')
  @Roles('doctor')
  /** Wrapped: a bare null would be an empty response body. */
  async profile(@CurrentUser() user: AuthUser) {
    return { profile: await this.careTeam.getProfile(user.userId) };
  }

  @Put('me/profile')
  @Roles('doctor')
  @Audit('doctor.profile.update')
  setProfile(@Body(new ZodValidationPipe(doctorProfileSchema)) body: DoctorProfileData, @CurrentUser() user: AuthUser) {
    return this.careTeam.setProfile(user.userId, body, new Date());
  }
}

/** The patient's side: choose a doctor, cancel a request, remove a doctor. */
@Controller('patients/:patientId/care-team')
@Roles('patient')
@OwnPatient()
export class CareTeamController {
  constructor(private readonly careTeam: CareTeamService) {}

  @Get()
  @Audit('care_team.read')
  list(@Param('patientId', ParseUUIDPipe) patientId: string) {
    return this.careTeam.careTeam(patientId);
  }

  /** Sending the request is the patient's consent to share data with this doctor. */
  @Post('requests')
  @Audit('care_team.request')
  request(
    @Param('patientId', ParseUUIDPipe) patientId: string,
    @Body(new ZodValidationPipe(createLinkRequestSchema)) body: CreateLinkRequestInput,
    @CurrentUser() user: AuthUser,
  ) {
    return this.careTeam.request(patientId, body.doctorUserId, user.userId, new Date());
  }

  @Post('requests/:requestId/cancel')
  @Audit('care_team.request.cancel')
  cancel(
    @Param('patientId', ParseUUIDPipe) patientId: string,
    @Param('requestId', ParseUUIDPipe) requestId: string,
    @CurrentUser() user: AuthUser,
  ) {
    return this.careTeam.cancel(patientId, requestId, user.userId, new Date());
  }

  @Delete('doctors/:doctorUserId')
  @HttpCode(204)
  @Audit('care_team.doctor.remove')
  async remove(
    @Param('patientId', ParseUUIDPipe) patientId: string,
    @Param('doctorUserId', ParseUUIDPipe) doctorUserId: string,
  ) {
    await this.careTeam.removeDoctor(patientId, doctorUserId, new Date());
  }
}

/** The doctor's side: incoming requests ("notifications") and the decision. */
@Controller('doctor/requests')
@Roles('doctor')
export class DoctorRequestsController {
  constructor(private readonly careTeam: CareTeamService) {}

  @Get()
  @Audit('care_team.requests.read')
  incoming(@CurrentUser() user: AuthUser) {
    return this.careTeam.incoming(user.userId, new Date());
  }

  @Post(':requestId/accept')
  @Audit('care_team.request.accept', { patientFromResult: 'patientId' })
  accept(@Param('requestId', ParseUUIDPipe) requestId: string, @CurrentUser() user: AuthUser) {
    return this.careTeam.accept(requestId, user.userId, new Date());
  }

  @Post(':requestId/decline')
  @Audit('care_team.request.decline', { patientFromResult: 'patientId' })
  decline(@Param('requestId', ParseUUIDPipe) requestId: string, @CurrentUser() user: AuthUser) {
    return this.careTeam.decline(requestId, user.userId, new Date());
  }
}
