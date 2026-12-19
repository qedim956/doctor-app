import { Body, Controller, Get, Headers, Param, ParseUUIDPipe, Post, Query } from '@nestjs/common';
import { type AskAssistantInput, askAssistantSchema, type PageQuery, pageQuerySchema } from '@clinic/domain';
import { Audit } from '../../../common/audit/audit.decorator.js';
import { type AuthUser, CurrentUser, OwnPatient, Roles } from '../../../common/auth/decorators.js';
import { localeFromHeader } from '../../../common/locale.js';
import { ZodValidationPipe } from '../../../common/zod-validation.pipe.js';
import { AssistantService } from '../application/assistant.service.js';

/** The patient's own AI assistant conversation (CLAUDE.md §5, §12). Doctors' access: not decided yet. */
@Controller('patients/:patientId/assistant')
@Roles('patient')
@OwnPatient()
export class AssistantController {
  constructor(private readonly assistant: AssistantService) {}

  @Get('messages')
  @Audit('assistant.read')
  list(@Param('patientId', ParseUUIDPipe) patientId: string, @Query(new ZodValidationPipe(pageQuerySchema)) page: PageQuery) {
    return this.assistant.list(patientId, page);
  }

  @Post('messages')
  @Audit('assistant.ask')
  ask(
    @Param('patientId', ParseUUIDPipe) patientId: string,
    @Body(new ZodValidationPipe(askAssistantSchema)) body: AskAssistantInput,
    @CurrentUser() user: AuthUser,
    @Headers('accept-language') acceptLanguage: string | undefined,
  ) {
    return this.assistant.ask(patientId, user.userId, body.text, localeFromHeader(acceptLanguage), new Date());
  }
}
