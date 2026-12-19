import { Body, Controller, Get, Headers, Param, ParseUUIDPipe, Post } from '@nestjs/common';
import { type ConsentDecisionInput, consentDecisionSchema } from '@clinic/domain';
import { Audit } from '../../../common/audit/audit.decorator.js';
import { type AuthUser, CurrentUser, OwnPatient, Roles } from '../../../common/auth/decorators.js';
import { localeFromHeader } from '../../../common/locale.js';
import { ZodValidationPipe } from '../../../common/zod-validation.pipe.js';
import { ConsentsService } from '../application/consents.service.js';

/** The patient's own consents (CLAUDE.md §5, §19). Doctors see consent only through the care-team link. */
@Controller('patients/:patientId/consents')
@Roles('patient')
@OwnPatient()
export class ConsentsController {
  constructor(private readonly consents: ConsentsService) {}

  @Get()
  @Audit('consents.read')
  status(@Param('patientId', ParseUUIDPipe) patientId: string, @Headers('accept-language') lang: string | undefined) {
    return this.consents.status(patientId, localeFromHeader(lang));
  }

  @Post()
  @Audit('consents.decide')
  decide(
    @Param('patientId', ParseUUIDPipe) patientId: string,
    @Body(new ZodValidationPipe(consentDecisionSchema)) body: ConsentDecisionInput,
    @CurrentUser() user: AuthUser,
    @Headers('accept-language') lang: string | undefined,
  ) {
    return this.consents.decide(patientId, user.userId, body, localeFromHeader(lang), new Date());
  }
}
