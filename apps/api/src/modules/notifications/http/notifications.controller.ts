import { Body, Controller, HttpCode, Post } from '@nestjs/common';
import { type RegisterPushTokenInput, registerPushTokenSchema, type UnregisterPushTokenInput, unregisterPushTokenSchema } from '@clinic/domain';
import { type AuthUser, CurrentUser, Roles } from '../../../common/auth/decorators.js';
import { ZodValidationPipe } from '../../../common/zod-validation.pipe.js';
import { NotificationsService } from '../application/notifications.service.js';

/** The signed-in device's push registration (CLAUDE.md §18). */
@Controller('notifications/push-tokens')
@Roles('patient', 'doctor')
export class NotificationsController {
  constructor(private readonly notifications: NotificationsService) {}

  @Post()
  @HttpCode(204)
  async register(@Body(new ZodValidationPipe(registerPushTokenSchema)) body: RegisterPushTokenInput, @CurrentUser() user: AuthUser) {
    await this.notifications.register(user, body, new Date());
  }

  @Post('unregister')
  @HttpCode(204)
  async unregister(@Body(new ZodValidationPipe(unregisterPushTokenSchema)) body: UnregisterPushTokenInput, @CurrentUser() user: AuthUser) {
    await this.notifications.unregister(user, body.token, new Date());
  }
}
