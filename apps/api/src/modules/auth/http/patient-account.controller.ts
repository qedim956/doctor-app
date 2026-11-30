import { Body, Controller, Param, ParseUUIDPipe, Post } from '@nestjs/common';
import { type CreatePatientAccountInput, createPatientAccountSchema } from '@clinic/domain';
import { Roles } from '../../../common/auth/decorators.js';
import { ZodValidationPipe } from '../../../common/zod-validation.pipe.js';
import { AuthService } from '../application/auth.service.js';

/** Doctor opens the patient's app account; the temporary password comes back once. */
@Controller('patients/:patientId/account')
@Roles('doctor')
export class PatientAccountController {
  constructor(private readonly auth: AuthService) {}

  @Post()
  open(
    @Param('patientId', ParseUUIDPipe) patientId: string,
    @Body(new ZodValidationPipe(createPatientAccountSchema)) body: CreatePatientAccountInput,
  ) {
    return this.auth.openPatientAccount({ patientId, email: body.email }, new Date());
  }
}
